/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

const fs = require('fs');
const path = require('path');
const sinon = require('sinon');

const c8ctl = require('../../c8ctl');

const FileContext = require('../file-context');

const { toFileUrl } = require('../util');

const { isDefined, omit } = require('min-dash');

const fooXML = readFile(path.resolve(__dirname, './fixtures/foo-process-application/foo.bpmn')),
      barXML = readFile(path.resolve(__dirname, './fixtures/foo-process-application/bar/bar.bpmn'));

const fixturesPath = path.resolve(__dirname, './fixtures');
const tmpPath = path.resolve(__dirname, './tmp');

describe('FileContext', function() {

  let fileContext,
      waitForEvent;

  beforeEach(function() {
    copyFiles(fixturesPath, tmpPath);

    fileContext = new FileContext(console);

    waitForEvent = createWaitForEvent(fileContext);
  });

  afterEach(function() {
    sinon.restore();

    fileContext.close();

    deleteDirectory(tmpPath);
  });


  it('adding file', async function() {

    // given
    const filePath = path.resolve(__dirname, './tmp/foo-process-application/foo.bpmn'),
          uri = toFileUrl(filePath);

    // when
    await waitForEvent(() => {
      fileContext.addFile(filePath);
    });

    // then
    expectItemsLength(fileContext, 1);

    const item = getItem(fileContext, uri);

    expect(item).to.exist;

    expect(item.uri).to.eql(uri);
    expect(item.file).to.exist;
    expect(item.file.contents).to.equal(fooXML);
    expect(item.metadata).to.exist;

    expectNoMessages(item);
  });


  it('adding file with explicit processor', async function() {

    // given
    const filePath = path.resolve(__dirname, './tmp/extensions/bpmn.unrecognized'),
          uri = toFileUrl(filePath);

    // when
    await waitForEvent(() => {
      fileContext.addFile(filePath, {
        processor: 'bpmn'
      });
    });

    // then
    expectItemsLength(fileContext, 1);

    const item = getItem(fileContext, uri);

    expect(item).to.exist;

    expect(item.uri).to.eql(uri);
    expect(item.file).to.exist;
    expect(item.file.contents).to.equal(fooXML);
    expect(item.metadata).to.exist;
    expect(item.metadata).eql({
      type: 'bpmn',
      processes: [
        {
          id: 'FooProcess',
          name: 'FooProcess'
        }
      ],
      linkedIds: [
        {
          type: 'bpmn',
          elementId: 'CallActivity_1',
          linkedId: 'BarProcess'
        }
      ]
    });
    expect(item.processor).to.eql('bpmn');

    expectNoMessages(item);
  });


  it('updating file', async function() {

    // given
    const filePath = path.resolve(__dirname, './tmp/foo-process-application/foo.bpmn'),
          uri = toFileUrl(filePath);

    // when
    await waitForEvent(() => {
      fileContext.addFile(filePath);
    });

    // then
    expectItemsLength(fileContext, 1);

    let item = getItem(fileContext, uri);

    expect(item).to.exist;

    expect(item.uri).to.eql(uri);
    expect(item.file).to.exist;
    expect(item.file.contents).to.equal(fooXML);

    expectNoMessages(item);

    // when
    writeFile(filePath, barXML);

    await waitForEvent(() => {

      // without watcher we need to trigger fileUpdated manually
      fileContext.fileUpdated(uri);
    });

    // then
    item = getItem(fileContext, uri);

    expect(item).to.exist;

    expect(item.uri).to.eql(uri);
    expect(item.file).to.exist;
    expect(item.file.contents).to.equal(barXML);

    expectNoMessages(item);
  });


  it('removing file', async function() {

    // given
    const filePath = path.resolve(__dirname, './tmp/foo-process-application/foo.bpmn');

    // when
    await waitForEvent(() => {
      fileContext.addFile(filePath);
    });

    // then
    expectItemsLength(fileContext, 1);

    // when
    fileContext.removeFile(filePath);

    // then
    expectItemsLength(fileContext, 0);
  });


  describe('reset', function() {

    it('should remove all indexed items', async function() {

      // given
      const filePath = path.resolve(__dirname, './tmp/foo-process-application/foo.bpmn');

      await waitForEvent(() => {
        fileContext.addFile(filePath);
      });

      expectItemsLength(fileContext, 1);

      // when
      fileContext.reset();

      // then
      expectItemsLength(fileContext, 0);
    });


    it('should remove all roots', async function() {

      // given
      const directoryPath = path.resolve(__dirname, './tmp/foo-process-application');

      await waitForEvent(() => {
        fileContext.addRoot(directoryPath);
      }, 'watcher:ready');

      expectRootsLength(fileContext, 1);

      // when
      fileContext.reset();

      // then
      expectRootsLength(fileContext, 0);
      expectItemsLength(fileContext, 0);
    });


    it('should allow re-adding a file after reset', async function() {

      // given
      const filePath = path.resolve(__dirname, './tmp/foo-process-application/foo.bpmn'),
            uri = toFileUrl(filePath);

      await waitForEvent(() => {
        fileContext.addFile(filePath);
      });

      fileContext.reset();

      // when
      await waitForEvent(() => {
        fileContext.addFile(filePath);
      });

      // then
      expectItemsLength(fileContext, 1);
      expect(getItem(fileContext, uri)).to.exist;
    });

  });


  describe('watching', function() {

    it('should watch by default', function() {

      // then
      expect(fileContext._watcher).to.exist;
    });


    it('adding root', async function() {

      // given
      const directoryPath = path.resolve(__dirname, './tmp/foo-process-application');

      // when
      await waitForEvent(() => {
        fileContext.addRoot(directoryPath);
      }, 'watcher:ready');

      // then
      expectRootsLength(fileContext, 1);

      expectItemsLength(fileContext, 6);

      expect(getItem(fileContext, toFileUrl(path.resolve(__dirname, './tmp/foo-process-application/.process-application')))).to.exist;
      expect(getItem(fileContext, toFileUrl(path.resolve(__dirname, './tmp/foo-process-application/foo.bpmn')))).to.exist;
      expect(getItem(fileContext, toFileUrl(path.resolve(__dirname, './tmp/foo-process-application/bar/bar.bpmn')))).to.exist;
      expect(getItem(fileContext, toFileUrl(path.resolve(__dirname, './tmp/foo-process-application/bar/baz/baz.dmn')))).to.exist;
      expect(getItem(fileContext, toFileUrl(path.resolve(__dirname, './tmp/foo-process-application/bar/baz/baz.form')))).to.exist;
      expect(getItem(fileContext, toFileUrl(path.resolve(__dirname, './tmp/foo-process-application/bar/baz/baz.rpa')))).to.exist;
    });


    it('adding Camunda project root', async function() {

      // given
      const directoryPath = path.resolve(__dirname, './tmp/camunda-project');

      // when
      await waitForEvent(() => {
        fileContext.addRoot(directoryPath);
      }, 'watcher:ready');

      // then
      expectRootsLength(fileContext, 1);
      expectItemsLength(fileContext, 1);

      expect(getItem(fileContext, toFileUrl(path.resolve(directoryPath, 'camunda.json')))).to.exist;
    });


    it('removing root', async function() {

      // given
      const directoryPath = path.resolve(__dirname, './tmp/foo-process-application');

      // when
      await waitForEvent(() => {
        fileContext.addRoot(directoryPath);
      }, 'watcher:ready');

      // then
      expectRootsLength(fileContext, 1);
      expectItemsLength(fileContext, 6);

      // when
      fileContext.removeRoot(directoryPath);

      // then
      expectRootsLength(fileContext, 0);
      expectItemsLength(fileContext, 6);
    });


    it('adding file', async function() {

      // given
      const filePath = path.resolve(__dirname, './tmp/foo-process-application/new.bpmn'),
            uri = toFileUrl(filePath);

      const directoryPath = path.resolve(__dirname, './tmp/foo-process-application');

      await waitForEvent(() => {
        fileContext.addRoot(directoryPath);
      }, 'watcher:ready');

      // when
      writeFile(filePath, fooXML);

      await waitFor(() => {
        return isDefined(getItem(fileContext, uri));
      });

      // then
      expect(getItem(fileContext, uri)).to.exist;
    });


    it('updating file', async function() {

      // given
      const filePath = path.resolve(__dirname, './tmp/foo-process-application/foo.bpmn'),
            uri = toFileUrl(filePath);

      const directoryPath = path.resolve(__dirname, './tmp/foo-process-application');

      // when
      await waitForEvent(() => {
        fileContext.addRoot(directoryPath);
      }, 'watcher:ready');

      // then
      let item = getItem(fileContext, uri);

      expect(item).to.exist;

      expect(item.uri).to.eql(uri);
      expect(item.file).to.exist;
      expect(item.file.contents).to.equal(fooXML);

      expectNoMessages(item);

      // when
      writeFile(filePath, barXML);

      await waitFor(() => {

        // with watcher we don't need to trigger fileUpdated manually
        return getItem(fileContext, uri).file.contents === barXML;
      });

      // then
      item = getItem(fileContext, uri);

      expect(item).to.exist;

      expect(item.uri).to.eql(uri);
      expect(item.file).to.exist;
      expect(item.file.contents).to.equal(barXML);

      expectNoMessages(item);
    });


    it('removing file', async function() {

      // given
      const filePath = path.resolve(__dirname, './tmp/foo-process-application/foo.bpmn');

      const directoryPath = path.resolve(__dirname, './tmp/foo-process-application');

      // when
      await waitForEvent(() => {
        fileContext.addRoot(directoryPath);
      }, 'watcher:ready');

      // then
      expect(getItem(fileContext, toFileUrl(filePath))).to.exist;

      // when
      fileContext.removeFile(filePath);

      // then
      expect(getItem(fileContext, toFileUrl(filePath))).not.to.exist;
    });



    describe('project resources', function() {

      const projectPath = path.resolve(__dirname, './tmp/foo-process-application');

      let resolveProjectResources;

      beforeEach(async function() {
        resolveProjectResources = sinon.stub(c8ctl, 'resolveProjectResources').resolves({ files: [] });

        await waitForEvent(() => {
          fileContext.addRoot(projectPath);
        }, 'watcher:ready');

        await waitFor(() => resolveProjectResources.called);
      });

      async function expectResolvedAgain(fn) {
        const callCount = resolveProjectResources.callCount;

        fn();

        await waitFor(() => resolveProjectResources.callCount > callCount);

        expect(resolveProjectResources).to.have.been.calledWith(projectPath);
      }


      it('should resolve again on file added', async function() {
        await expectResolvedAgain(() => writeFile(path.join(projectPath, 'new.bpmn'), fooXML));
      });


      it('should resolve again on file removed', async function() {
        await expectResolvedAgain(() => fs.unlinkSync(path.join(projectPath, 'foo.bpmn')));
      });


      it('should resolve again on .c8ignore change', async function() {

        // given
        writeFile(path.join(projectPath, '.c8ignore'), 'bar/\n');

        await waitFor(() => resolveProjectResources.callCount > 1);

        // then
        await expectResolvedAgain(() => writeFile(path.join(projectPath, '.c8ignore'), '*.bpmn\n'));
      });


      it('should resolve again on project file change', async function() {
        await expectResolvedAgain(() => writeFile(path.join(projectPath, '.process-application'), '{ "deployResources": [ "foo.bpmn" ] }'));
      });

    });

  });


  describe('asynchronous processing', function() {

    let pending;

    beforeEach(function() {
      fileContext.close();

      pending = [];

      const processor = {
        id: 'slow',
        extensions: [ '.slow' ],
        process: () => new Promise((resolve, reject) => pending.push({ resolve, reject }))
      };

      fileContext = new FileContext(console, { watch: false, processors: [ processor ] });
    });


    it('should not let an outdated result override a newer one', async function() {

      // given
      const filePath = path.join(tmpPath, 'foo.slow');

      writeFile(filePath, 'foo');

      const first = fileContext.addFile(filePath);
      const second = fileContext.addFile(filePath);

      await waitFor(() => pending.length === 2);

      // when
      pending[1].resolve({ result: 'new' });
      await second;

      pending[0].resolve({ result: 'old' });
      await first;

      // then
      expect(getItem(fileContext, toFileUrl(filePath)).metadata).to.eql({ result: 'new' });
    });


    it('should not let an outdated failure override a newer result', async function() {

      // given
      const filePath = path.join(tmpPath, 'foo.slow');

      writeFile(filePath, 'foo');

      const first = fileContext.addFile(filePath);
      const second = fileContext.addFile(filePath);

      await waitFor(() => pending.length === 2);

      // when
      pending[1].resolve({ result: 'new' });
      await second;

      pending[0].reject(new Error('outdated'));
      await first.catch(() => {});

      // then
      const item = getItem(fileContext, toFileUrl(filePath));

      expect(item.metadata).to.eql({ result: 'new' });
      expectNoMessages(item);
    });


    it('should not report a result after reset', async function() {

      // given
      const filePath = path.join(tmpPath, 'foo.slow');

      writeFile(filePath, 'foo');

      const added = fileContext.addFile(filePath);

      await waitFor(() => pending.length === 1);

      const updated = [];

      fileContext.on('indexer:updated', item => updated.push(item));

      // when
      fileContext.reset();

      pending[0].resolve({ result: 'old' });
      await added;

      // then
      expect(updated).to.be.empty;
      expectItemsLength(fileContext, 0);
    });

  });


  describe('error handling', function() {

    it('should NOT throw for unrecognized extension', async function() {

      // given
      const filePath = path.resolve(__dirname, './tmp/extensions/bpmn.unrecognized');

      // when
      const item = await fileContext.addFile(filePath);

      // then
      expect(item).to.exist;
      expect(item.metadata).to.be.null;

      expectMessages(item, [
        {
          error: true,
          message: /No processor found/,
          source: 'process-error'
        }
      ]);
    });


    it('should NOT throw for no extension', async function() {

      // given
      const filePath = path.resolve(__dirname, './tmp/extensions/no-extension');

      // when
      const item = await fileContext.addFile(filePath);

      // then
      expect(item).to.exist;
      expect(item.metadata).to.be.null;

      expectMessages(item, [
        {
          error: true,
          message: /No processor found/,
          source: 'process-error'
        }
      ]);
    });


    it('should NOT throw for empty BPMN', async function() {

      // given
      const filePath = path.resolve(__dirname, './tmp/broken-files/empty.bpmn');

      // when
      const item = await fileContext.addFile(filePath);

      // then
      expect(item).to.exist;
      expect(item.metadata).to.eql({
        type: 'bpmn',
        processes: [],
        linkedIds: []
      });

      expectNoMessages(item);
    });


    it('should NOT throw for empty DMN', async function() {

      // given
      const filePath = path.resolve(__dirname, './tmp/broken-files/empty.dmn');

      // when
      const item = await fileContext.addFile(filePath);

      // then
      expect(item).to.exist;
      expect(item.metadata).to.eql({
        type: 'dmn',
        decisions: [],
        linkedIds: []
      });

      expectNoMessages(item);
    });


    it('should NOT throw for empty form', async function() {

      // given
      const filePath = path.resolve(__dirname, './tmp/broken-files/empty.form');

      // when
      const item = await fileContext.addFile(filePath);

      // then
      expect(item).to.exist;
      expect(item.metadata).to.eql({
        type: 'form',
        forms: [],
        linkedIds: []
      });

      expectNoMessages(item);
    });


    it('should NOT throw for null form', async function() {

      // given
      const filePath = path.resolve(__dirname, './tmp/broken-files/form-null.form');

      // when
      const item = await fileContext.addFile(filePath);

      // then
      expect(item).to.exist;
      expect(item.metadata).be.null;

      expectMessages(item, [
        {
          error: true,
          message: /Failed to parse form file: Cannot/,
          source: 'process-error'
        }
      ]);
    });


    it('should NOT throw for empty RPA script', async function() {

      // given
      const filePath = path.resolve(__dirname, './tmp/broken-files/empty.rpa');

      // when
      const item = await fileContext.addFile(filePath);

      // then
      expect(item).to.exist;
      expect(item.metadata).to.eql({
        type: 'rpa',
        scripts: [],
        linkedIds: []
      });

      expectNoMessages(item);
    });

  });


  describe('symlinks', function() {

    it('should not follow symlinks', async function() {

      // given
      const directoryPath = path.resolve(__dirname, './tmp/symlink');

      // when
      await waitForEvent(() => {
        fileContext.addRoot(directoryPath);
      }, 'watcher:ready');

      // then
      expectRootsLength(fileContext, 1);
      expectItemsLength(fileContext, 2);

      expect(getItem(fileContext, toFileUrl(path.resolve(__dirname, './tmp/symlink/.process-application')))).to.exist;
      expect(getItem(fileContext, toFileUrl(path.resolve(__dirname, './tmp/symlink/bar/empty.bpmn')))).to.exist;
    });
  });


  describe('processing', function() {

    it('BPMN file', async function() {

      // given
      const filePath = path.resolve(__dirname, './tmp/foo-process-application/foo.bpmn'),
            uri = toFileUrl(filePath);

      // when
      await waitForEvent(() => {
        fileContext.addFile(filePath);
      });

      // then
      expectItemsLength(fileContext, 1);

      const item = getItem(fileContext, uri);

      expect(item).to.exist;

      expect(item.metadata).to.eql({
        'processes': [
          {
            'id': 'FooProcess',
            'name': 'FooProcess'
          }
        ],
        'linkedIds': [
          {
            'elementId': 'CallActivity_1',
            'linkedId': 'BarProcess',
            'type': 'bpmn'
          }
        ],
        'type': 'bpmn'
      });
    });


    it('DMN file', async function() {

      // given
      const filePath = path.resolve(__dirname, './tmp/foo-process-application/bar/baz/baz.dmn'),
            uri = toFileUrl(filePath);

      // when
      await waitForEvent(() => {
        fileContext.addFile(filePath);
      });

      // then
      expectItemsLength(fileContext, 1);

      const item = getItem(fileContext, uri);

      expect(item).to.exist;

      expect(item.metadata).to.eql({
        'decisions': [
          {
            'id': 'BarDecision',
            'name': 'BarDecision'
          },
          {
            'id': 'BazDecision',
            'name': 'BazDecision'
          },
          {
            'id': 'FooDecision',
            'name': 'FooDecision'
          },
        ],
        'linkedIds': [],
        'type': 'dmn'
      });
    });


    it('form file', async function() {

      // given
      const filePath = path.resolve(__dirname, './tmp/foo-process-application/bar/baz/baz.form'),
            uri = toFileUrl(filePath);

      // when
      await waitForEvent(() => {
        fileContext.addFile(filePath);
      });

      // then
      expectItemsLength(fileContext, 1);

      const item = getItem(fileContext, uri);

      expect(item).to.exist;

      expect(item.metadata).to.eql({
        'forms': [
          {
            'id': 'BazForm',
            'name': 'BazForm'
          }
        ],
        'linkedIds': [],
        'type': 'form'
      });
    });


    it('Camunda project file', async function() {

      // given
      const projectPath = path.resolve(__dirname, './tmp/camunda-project');

      const filePath = path.join(projectPath, 'camunda.json'),
            uri = toFileUrl(filePath);

      sinon.stub(c8ctl, 'resolveProjectResources').resolves({
        files: [ path.join(projectPath, 'b.bpmn'), path.join(projectPath, 'a.bpmn') ]
      });

      // when
      await waitForEvent(() => {
        fileContext.addFile(filePath);
      });

      // then
      expectItemsLength(fileContext, 1);

      expect(getItem(fileContext, uri).metadata).to.eql({
        type: 'camundaProject',
        resources: {
          selected: [ path.join(projectPath, 'a.bpmn'), path.join(projectPath, 'b.bpmn') ],
          error: null
        }
      });
    });


    it('Camunda project file with deployResources (c8ctl)', async function() {

      // given
      const projectPath = path.resolve(__dirname, './tmp/foo-process-application');

      const filePath = path.join(projectPath, 'camunda.json'),
            uri = toFileUrl(filePath);

      writeFile(filePath, JSON.stringify({ deployResources: [ 'bar/**', '!bar/baz/' ] }));

      // when
      await waitForEvent(() => {
        fileContext.addFile(filePath);
      });

      // then
      expect(getItem(fileContext, uri).metadata).to.eql({
        type: 'camundaProject',
        resources: {
          selected: [
            path.join(projectPath, 'bar/bar.bpmn'),
            path.join(projectPath, 'bar/bar.txt')
          ],
          error: null
        }
      });
    });


    it('Camunda project file with error', async function() {

      // given
      const filePath = path.resolve(__dirname, './tmp/camunda-project/camunda.json'),
            uri = toFileUrl(filePath);

      sinon.stub(c8ctl, 'resolveProjectResources').rejects(
        Object.assign(new Error('Invalid "deployResources"'), { code: 'invalid-config' })
      );

      // when
      await waitForEvent(() => {
        fileContext.addFile(filePath);
      });

      // then
      expect(getItem(fileContext, uri).metadata.resources).to.eql({
        selected: [],
        error: 'camunda.json is invalid. Check its JSON syntax and the "deployResources" patterns.'
      });
    });


    it('Camunda project file with unknown error', async function() {

      // given
      const filePath = path.resolve(__dirname, './tmp/camunda-project/camunda.json'),
            uri = toFileUrl(filePath);

      sinon.stub(c8ctl, 'resolveProjectResources').rejects(new Error('unexpected'));

      // when
      await waitForEvent(() => {
        fileContext.addFile(filePath);
      });

      // then
      expect(getItem(fileContext, uri).metadata.resources.error).to.eql('The project files can\'t be resolved.');
    });


    it('Camunda project file without deployable files', async function() {

      // given
      const filePath = path.resolve(__dirname, './tmp/camunda-project/camunda.json'),
            uri = toFileUrl(filePath);

      sinon.stub(c8ctl, 'resolveProjectResources').rejects(
        Object.assign(new Error('Use --force to include all files'), { code: 'no-deployable-files' })
      );

      // when
      await waitForEvent(() => {
        fileContext.addFile(filePath);
      });

      // then
      expect(getItem(fileContext, uri).metadata.resources.error).to.eql('No deployable files found in the project.');
    });


    it('legacy Camunda project file', async function() {

      // given
      const filePath = path.resolve(__dirname, './tmp/extensions/.process-application'),
            uri = toFileUrl(filePath);

      // when
      await waitForEvent(() => {
        fileContext.addFile(filePath);
      });

      // then
      const item = getItem(fileContext, uri);

      expect(item).to.exist;
      expect(item.metadata).to.include({
        type: 'camundaProject'
      });
      expect(item.metadata.resources).to.have.property('selected');
    });


    it('rpa file', async function() {

      // given
      const filePath = path.resolve(__dirname, './tmp/foo-process-application/bar/baz/baz.rpa'),
            uri = toFileUrl(filePath);

      // when
      await waitForEvent(() => {
        fileContext.addFile(filePath);
      });

      // then
      expectItemsLength(fileContext, 1);

      const item = getItem(fileContext, uri);

      expect(item).to.exist;

      expect(item.metadata).to.eql({
        'scripts': [
          {
            'id': 'RPAScript',
            'name': 'NamedScript'
          }
        ],
        'linkedIds': [],
        'type': 'rpa'
      });
    });

  });

});

function createWaitForEvent(fileContext) {
  return function waitForEvent(fn, event = 'workqueue:empty') {
    return new Promise((resolve) => {
      fileContext.on(event, resolve);

      fn();
    });
  };
}

function waitFor(fn) {
  return /** @type {Promise<void>} */(new Promise((resolve) => {

    // set up interval to check condition every 100ms and resolve once condition is met
    const interval = setInterval(() => {
      if (fn()) {
        clearInterval(interval);

        resolve();
      }
    }, 100);
  }));
};

function expectRootsLength(fileContext, length) {
  expect(fileContext._indexer.getRoots()).to.have.length(length);
}

function expectItemsLength(fileContext, length) {
  expect(fileContext._indexer.getItems()).to.have.length(length);
}

function getItem(fileContext, uri) {
  return fileContext._indexer.items.get(uri);
}

function expectMessages(item, messages) {
  expect(item.file.messages).to.have.length(messages.length);

  messages.forEach((message, index) => {
    const itemMessage = item.file.messages[ index ];

    expect(itemMessage).to.include(omit(message, 'message'));

    expect(itemMessage.message).to.match(message.message);
  });
}

function expectNoMessages(item) {
  expect(item.file.messages).to.have.length(0);
}

function copyFiles(fixturesPath, tmpPath) {
  fs.mkdirSync(tmpPath, { recursive: true });

  fs.cpSync(fixturesPath, tmpPath, {
    recursive: true,
    dereference: true,
    filter: (src, dest) => {
      const stats = fs.lstatSync(src);

      return !stats.isSymbolicLink();
    }
  });
}

function deleteDirectory(tmpPath) {
  fs.rmSync(tmpPath, { recursive: true, force: true });
}

function readFile(filePath) {
  return fs.readFileSync(filePath, 'utf8');
}

function writeFile(filePath, contents) {
  fs.writeFileSync(filePath, contents, 'utf8');
}
