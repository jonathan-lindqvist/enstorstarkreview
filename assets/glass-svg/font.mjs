// A minimal TrueType reader: glyph outlines as SVG paths in font units, y up.

export function parseFont(bytes) {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const u16 = (at) => view.getUint16(at);
	const i16 = (at) => view.getInt16(at);
	const u32 = (at) => view.getUint32(at);

	const tables = {};
	for (let i = 0; i < u16(4); i++) {
		const at = 12 + i * 16;
		const tag = String.fromCharCode(...bytes.subarray(at, at + 4));
		tables[tag] = u32(at + 8);
	}
	for (const tag of ['head', 'cmap', 'hhea', 'hmtx', 'loca', 'glyf']) {
		if (tables[tag] === undefined) throw new Error(`font has no ${tag} table`);
	}

	const unitsPerEm = u16(tables.head + 18);
	const longLoca = i16(tables.head + 50) === 1;
	const metricCount = u16(tables.hhea + 34);

	const glyphOffset = (index) =>
		longLoca ? u32(tables.loca + index * 4) : u16(tables.loca + index * 2) * 2;

	const advance = (index) => u16(tables.hmtx + Math.min(index, metricCount - 1) * 4);

	// cmap format 4 (Windows Unicode BMP).
	let format4;
	for (let i = 0; i < u16(tables.cmap + 2); i++) {
		const at = tables.cmap + 4 + i * 8;
		const offset = tables.cmap + u32(at + 4);
		if (u16(at) === 3 && u16(at + 2) === 1 && u16(offset) === 4) format4 = offset;
	}
	if (format4 === undefined) throw new Error('font has no Unicode cmap');

	function glyphIndex(code) {
		const segments = u16(format4 + 6) / 2;
		const ends = format4 + 14;
		const starts = ends + segments * 2 + 2;
		const deltas = starts + segments * 2;
		const ranges = deltas + segments * 2;
		for (let s = 0; s < segments; s++) {
			if (code > u16(ends + s * 2)) continue;
			const start = u16(starts + s * 2);
			if (code < start) return 0;
			const range = u16(ranges + s * 2);
			if (range === 0) return (code + i16(deltas + s * 2)) & 0xffff;
			const at = ranges + s * 2 + range + (code - start) * 2;
			const index = u16(at);
			return index === 0 ? 0 : (index + i16(deltas + s * 2)) & 0xffff;
		}
		return 0;
	}

	// Contours as lists of { x, y, on } points.
	function contours(index, dx = 0, dy = 0) {
		const start = tables.glyf + glyphOffset(index);
		if (glyphOffset(index + 1) === glyphOffset(index)) return [];
		const count = i16(start);
		if (count < 0) return composite(start + 10, dx, dy);

		const endPoints = [];
		for (let c = 0; c < count; c++) endPoints.push(u16(start + 10 + c * 2));
		const total = count ? endPoints[count - 1] + 1 : 0;
		let at = start + 10 + count * 2;
		at += 2 + u16(at);

		const flags = [];
		while (flags.length < total) {
			const flag = bytes[at++];
			flags.push(flag);
			if (flag & 8) for (let r = bytes[at++]; r > 0; r--) flags.push(flag);
		}
		const coords = (shortBit, sameBit) => {
			let value = 0;
			return flags.map((flag) => {
				if (flag & shortBit) {
					const delta = bytes[at++];
					value += flag & sameBit ? delta : -delta;
				} else if (!(flag & sameBit)) {
					value += i16(at);
					at += 2;
				}
				return value;
			});
		};
		const xs = coords(2, 16);
		const ys = coords(4, 32);

		const result = [];
		let first = 0;
		for (const last of endPoints) {
			const points = [];
			for (let p = first; p <= last; p++) {
				points.push({ x: xs[p] + dx, y: ys[p] + dy, on: (flags[p] & 1) === 1 });
			}
			result.push(points);
			first = last + 1;
		}
		return result;
	}

	// Composite glyphs: only offset placement, which is all simple Latin fonts use.
	function composite(at, dx, dy) {
		const result = [];
		for (;;) {
			const flags = u16(at);
			const component = u16(at + 2);
			at += 4;
			if (!(flags & 2)) throw new Error('composite glyphs with point matching are not supported');
			let x, y;
			if (flags & 1) {
				x = i16(at);
				y = i16(at + 2);
				at += 4;
			} else {
				x = view.getInt8(at);
				y = view.getInt8(at + 1);
				at += 2;
			}
			if (flags & (8 | 64 | 128)) throw new Error('scaled composite glyphs are not supported');
			result.push(...contours(component, dx + x, dy + y));
			if (!(flags & 32)) return result;
		}
	}

	// Quadratic TrueType contour to an SVG path, with implied on-curve midpoints.
	function contourPath(points) {
		const start = points.findIndex((p) => p.on);
		const ring =
			start === -1
				? [
						{
							x: (points[0].x + points.at(-1).x) / 2,
							y: (points[0].y + points.at(-1).y) / 2,
							on: true
						},
						...points
					]
				: [...points.slice(start), ...points.slice(0, start)];
		const parts = [`M${ring[0].x} ${ring[0].y}`];
		let control = null;
		for (const p of [...ring.slice(1), ring[0]]) {
			if (p.on) {
				parts.push(control ? `Q${control.x} ${control.y} ${p.x} ${p.y}` : `L${p.x} ${p.y}`);
				control = null;
			} else if (control) {
				const mx = (control.x + p.x) / 2;
				const my = (control.y + p.y) / 2;
				parts.push(`Q${control.x} ${control.y} ${mx} ${my}`);
				control = p;
			} else {
				control = p;
			}
		}
		return `${parts.join(' ')} Z`;
	}

	return {
		unitsPerEm,
		glyph(char) {
			const index = glyphIndex(char.codePointAt(0));
			if (index === 0) throw new RangeError(`font has no glyph for ${char}`);
			return { d: contours(index).map(contourPath).join(' '), advance: advance(index) };
		}
	};
}
