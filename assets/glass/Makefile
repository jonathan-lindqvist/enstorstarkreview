PLATFORM = linux/amd64
ROOT = $(abspath ../..)
IMAGE = enstorstark-glass-$(shell printf %s '$(ROOT)' | cksum | cut -d' ' -f1)
RUN = docker run --rm --network none --platform $(PLATFORM) --user $(shell id -u):$(shell id -g)

.PHONY: help
help:
	@echo 'make build   regenerate the shipped glass, logo and launcher images'
	@echo 'make verify  test and compare the shipped images byte for byte'
	@echo 'make test    run the SVG generator tests'

.PHONY: image
image:
	docker buildx build --load --platform $(PLATFORM) -q -t $(IMAGE) -f Dockerfile '$(ROOT)' >/dev/null

.PHONY: build
build: image
	$(RUN) -v '$(ROOT)':/repo -w /repo $(IMAGE)

.PHONY: test
test: image
	$(RUN) --entrypoint node $(IMAGE) --test /work/assets/glass/glass.test.mjs /work/assets/glass/logo.test.mjs

.PHONY: verify
verify: test
	$(RUN) -v '$(ROOT)':/repo:ro -w /repo $(IMAGE) --check
