IMAGE = enstorstark-glass-svg
# No network, read-only sources, the host user and a fixed environment: the build sees nothing else.
RUN = docker run --rm --network none --user $(shell id -u):$(shell id -g) \
	-v '$(CURDIR)':/src:ro -v '$(CURDIR)/output':/out $(IMAGE)

.PHONY: help
help:
	@echo 'make test    run the generator tests'
	@echo 'make build   test, then generate output/*.svg and output/SHA256SUMS'
	@echo 'make verify  rebuild and fail unless it matches the committed SHA256SUMS'
	@echo 'make lock    rebuild and commit the result as the new SHA256SUMS'

.PHONY: image
image:
	docker build -q -t $(IMAGE) . >/dev/null

.PHONY: test
test: image
	mkdir -p output
	$(RUN) --test /src/glass.test.mjs

.PHONY: build
build: test
	rm -rf output && mkdir output
	$(RUN) /src/build.mjs /out

.PHONY: verify
verify: build
	diff -u SHA256SUMS output/SHA256SUMS
	@echo 'glass-svg: output matches SHA256SUMS'

.PHONY: lock
lock: build
	cp output/SHA256SUMS SHA256SUMS
