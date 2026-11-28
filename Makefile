# Each target calls the npm script of the same name. See package.json.

.PHONY: install start stop build test e2e lint format-check check-pictures check-release test-mac e2e-mac mac check deploy

# Installs the packages and the Chromium browser that the end to end tests use.
install:
	npm install
	npm exec -- playwright install chromium

start:
	npm start

# Ends the dev server that `make start` left running on port 4200.
stop:
	@pids=$$(lsof -ti tcp:4200 -sTCP:LISTEN); \
	if [ -n "$$pids" ]; then kill $$pids && echo "Stopped the server on port 4200."; \
	else echo "Nothing is running on port 4200."; fi

build:
	npm run build

test:
	npm test

e2e:
	npm run e2e

lint:
	npm run lint

format-check:
	npm run format:check

check-pictures:
	npm run check:pictures

# Checks the files of the public release, and looks for secrets in the tracked files and the history.
check-release:
	npm run check:release

# Runs the unit tests of the Electron code of the Mac app.
test-mac:
	npm run test:mac

# Builds the app and runs the end to end tests of the Mac app, which start Electron on the build.
e2e-mac:
	npm run e2e:mac

# Builds the app and makes the disk image of the Mac app in release/. The target check does not run
# it, because it downloads Electron for both kinds of Mac and takes a few minutes.
mac:
	npm run mac

# Runs every check in turn and stops at the first one that fails. It has no step for the build of
# its own, because e2e-mac builds the app before it tests it.
check:
	$(MAKE) lint
	$(MAKE) format-check
	$(MAKE) check-pictures
	$(MAKE) check-release
	$(MAKE) test
	$(MAKE) test-mac
	$(MAKE) e2e
	$(MAKE) e2e-mac

# Builds the app and sends the build to Firebase Hosting, which serves it at https://symple-2.web.app.
# It does not run the checks, so run `make check` first.
deploy:
	npm run deploy
