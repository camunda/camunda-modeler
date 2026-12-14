# Local Bootstrap: Connection Diagnostics

The client depends on library changes that are not released yet. To try this branch, pack each library from its pull request and install the packed artifacts.

## Dependencies

| Package | Pull request | Branch | Commit |
|---|---|---|---|
| `bpmn-js-element-templates@2.44.0` | [bpmn-io/bpmn-js-element-templates#344](https://github.com/bpmn-io/bpmn-js-element-templates/pull/344) | `nikku-configuration-reference-index` | `ae31ef42b57932bb302e86e21b23ff7a94cff1da` |
| `bpmn-js-diagnostics@0.1.0` (new) | [bpmn-io/bpmn-js-diagnostics#1](https://github.com/bpmn-io/bpmn-js-diagnostics/pull/1) | `nikku-bpmn-js-diagnostics` | `a82873b2db5022a204dd01491305e75ff9e82f0c` |
| `@camunda/modeler-core@0.1.0` (new, `/configurations` and `/probes`) | [camunda/modeler-core#1](https://github.com/camunda/modeler-core/pull/1), stacked on [#2](https://github.com/camunda/modeler-core/pull/2) | `nikku-modeler-core-configuration-validation` | `da67b9d2a4b88fd3a613aaada9fa7bfa435f29cc` |
| `@camunda/linting@4.4.0` (to be released as 5.0.0) | [camunda/linting#193](https://github.com/camunda/linting/pull/193) | `nikku-linting-diagnostics-source` | `142cddf802573635b8b5416ea39b30d528cd7453` |

The commits identify the dependency builds tested with this branch. Later pushes to those branches may require changes here.

Element-templates was tested with `2.44.1-local.7bb634c5`, built from pre-PR commit `7bb634c5716b5998bb01ad617908455dc7927ff6`, archive SHA256 `2bb9e4ab1cfbcec6f3d476fc72baf6002fc10be2ad55dccd33445bd6b0ce83b5`. Its build sources match the pinned PR revision above (only the changelog differs). Use that GitHub-resolvable revision for a fresh build; its archive bytes and version will differ from the locally suffixed tested artifact.

## Diagnostics ownership

`diagnostics` is the single source of the problems shown for a document. Producers only write a source:

* The app lints a tab on request and returns `{ reports, ruleErrors }` to the requesting editor. Both lists use the diagnostics report format. It stores no lint results and drops superseded ones.
* BPMN editors apply `diagnostics.set({ lint: reports, 'lint-rule-errors': ruleErrors })` atomically, including empty lists to clear old failures. Diagram behaviors own their sources. The app computes the `engine-version` source (target version vs. connected cluster) and editors apply it like any other source.
* Forms, RPA and Cloud DMN have no diagram `diagnostics`. They keep their sources in the editor cache and publish the combined list the same way.

Editors publish all reports on change and on mount (`diagnostics-changed`); the app keeps only that per-tab snapshot. BPMN reports are enriched with element names at this boundary, preserving existing names and id-less reports. The problems panel, status bar, deploy, start instance and task testing read it, and only `lint` errors block. A lint rule that fails to run is an id-less `lint-rule-errors` warning, shown at diagram level with the label "Rule error" and the rule/message context. Non-BPMN editors replace both lint sources together and publish once too.

The app no longer lints on save: saving to another path reloads element templates, which re-lints; the other lint inputs do not depend on the path.

The configuration sync factory receives `{ modeler, fetchByName }`. Its initial sync is awaited on mount; the subsequent capability/instance reload intentionally refreshes references after selectable instances are available. Cluster teardown clears the old instances and destroys their sync before creating the next one.

## Steps

```sh
# 1. pack each library from its pull request branch
git clone https://github.com/<org>/<repo> && cd <repo>
git checkout <branch>
npm ci && npm pack

# 2. install the Modeler from its lockfile
cd <camunda-modeler>
npm ci

# 3. install all four tarballs at the root, in ONE command
#    (each install prunes packages that previous --no-save installs added)
npm install --no-save --no-audit --no-fund \
  <bpmn-js-element-templates-2.44.0.tgz> \
  <bpmn-js-diagnostics-0.1.0.tgz> \
  <camunda-modeler-core-0.1.0.tgz> \
  <camunda-linting-4.4.0.tgz>

#    remove nested registry copies of element-templates, if any, so that
#    all imports resolve the packed build
rm -rf client/node_modules/bpmn-js-element-templates \
  node_modules/camunda-bpmn-js/node_modules/bpmn-js-element-templates

# 4. verify
npm run all
npm run bpmn-io-modelers:test
```

## Limitations

* `client/package.json` declares `bpmn-js-diagnostics@^0.1.0`, `@camunda/modeler-core@^0.1.0`, `bpmn-js-element-templates@^2.44.0` and `@camunda/linting@^4.4.0`. `package-lock.json` is not updated, because the new packages are not published. So `npm ci` on this branch fails, and `npm install` fails until the new packages are published. Run step 2 with the lockfile of a commit before these dependency changes, or use `npm install --no-save` on top of an existing install.
* The packed `@camunda/linting@4.4.0` collides with the published version, which lacks these changes. Element-templates uses a local prerelease build.
* The `@camunda/linting` change makes `Linter#lint` return `{ reports, ruleErrors }`, both diagnostics-shaped (`severity`, `documentation`, no `source`), and removes the `@camunda/linting/modeler` module (`Linting`, `setErrors`, `showError`). Desktop publishes them as the `lint` and `lint-rule-errors` sources. It ships as 5.0.0; the client range must be updated then.
* Do not record tarball paths in `package.json`.
