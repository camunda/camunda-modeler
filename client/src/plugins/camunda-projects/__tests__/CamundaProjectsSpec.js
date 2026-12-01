/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import { expect } from 'chai';
import * as sinon from 'sinon';

import CamundaProjects from '../CamundaProjects';

const { spy } = sinon;


describe('CamundaProjects', function() {

  let camundaProjects;

  beforeEach(function() {
    camundaProjects = new CamundaProjects();
  });


  describe('<items-changed>', function() {

    it('should open Camunda project on <items-changed>', function() {

      // given
      const changedSpy = spy();

      camundaProjects.on('changed', changedSpy);

      camundaProjects.emit('activeTab-changed', DEFAULT_ACTIVE_TAB);

      expect(camundaProjects.hasOpen()).to.be.false;

      // when
      camundaProjects.emit('items-changed', DEFAULT_ITEMS_CAMUNDA_PROJECT);

      // then
      expect(camundaProjects.hasOpen()).to.be.true;
      expect(camundaProjects.getItems()).to.have.length(1);

      expect(changedSpy).to.have.been.calledOnce;
    });


    it('should not open Camunda project on <items-changed> (no Camunda project)', function() {

      // given
      const changedSpy = spy();

      camundaProjects.on('changed', changedSpy);

      camundaProjects.emit('activeTab-changed', DEFAULT_ACTIVE_TAB);

      expect(camundaProjects.hasOpen()).to.be.false;

      // when
      camundaProjects.emit('items-changed', DEFAULT_ITEMS);

      // then
      expect(camundaProjects.hasOpen()).to.be.false;
      expect(camundaProjects.getItems()).to.have.length(0);

      expect(changedSpy).to.not.have.been.called;
    });


    it('should not open Camunda project on <items-changed> (item not found)', function() {

      // given
      const changedSpy = spy();

      camundaProjects.on('changed', changedSpy);

      camundaProjects.emit('activeTab-changed', DEFAULT_ITEMS_CAMUNDA_PROJECT[2]);

      expect(camundaProjects.hasOpen()).to.be.false;

      // when
      camundaProjects.emit('items-changed', [
        DEFAULT_ITEMS_CAMUNDA_PROJECT[0],
        DEFAULT_ITEMS_CAMUNDA_PROJECT[1]
      ]);

      // then
      expect(camundaProjects.hasOpen()).to.be.false;
      expect(camundaProjects.getItems()).to.have.length(0);

      expect(changedSpy).to.not.have.been.called;
    });


    it('should not open Camunda project on <items-changed> (empty tab)', function() {

      // given
      const changedSpy = spy();

      camundaProjects.on('changed', changedSpy);

      camundaProjects.emit('activeTab-changed', EMPTY_TAB);

      expect(camundaProjects.hasOpen()).to.be.false;

      // when
      camundaProjects.emit('items-changed', DEFAULT_ITEMS_CAMUNDA_PROJECT);

      // then
      expect(camundaProjects.hasOpen()).to.be.false;
      expect(camundaProjects.getItems()).to.have.length(0);

      expect(changedSpy).to.not.have.been.called;
    });


    it('should not open Camunda project on <items-changed> (unsaved tab)', function() {

      // given
      const changedSpy = spy();

      camundaProjects.on('changed', changedSpy);

      camundaProjects.emit('activeTab-changed', UNSAVED_TAB);

      expect(camundaProjects.hasOpen()).to.be.false;

      // when
      camundaProjects.emit('items-changed', DEFAULT_ITEMS_CAMUNDA_PROJECT);

      // then
      expect(camundaProjects.hasOpen()).to.be.false;
      expect(camundaProjects.getItems()).to.have.length(0);

      expect(changedSpy).to.not.have.been.called;
    });


    it('should close Camunda project on <items-changed>', function() {

      // given
      camundaProjects.emit('activeTab-changed', DEFAULT_ACTIVE_TAB);
      camundaProjects.emit('items-changed', DEFAULT_ITEMS_CAMUNDA_PROJECT);

      expect(camundaProjects.hasOpen()).to.be.true;

      const changedSpy = spy();

      camundaProjects.on('changed', changedSpy);

      // when
      camundaProjects.emit('items-changed', DEFAULT_ITEMS);

      // then
      expect(camundaProjects.hasOpen()).to.be.false;
      expect(camundaProjects.getItems()).to.have.length(0);

      expect(changedSpy).to.have.been.calledOnce;
    });


    it('should keep project open on <items-changed> (project file renamed)', function() {

      // given
      camundaProjects.emit('activeTab-changed', DEFAULT_ACTIVE_TAB);
      camundaProjects.emit('items-changed', DEFAULT_ITEMS_CAMUNDA_PROJECT);

      expect(camundaProjects.hasOpen()).to.be.true;

      const changedSpy = spy();

      camundaProjects.on('changed', changedSpy);

      // when
      // project file renamed, e.g. `.process-application` to `camunda.json`
      camundaProjects.emit('items-changed', [
        {
          file: {
            name: '.process-application',
            uri: 'file:///C:/camunda-project/.process-application',
            path: 'C://camunda-project/.process-application',
            dirname: 'C://camunda-project',
            contents: '{}'
          },
          metadata: {
            type: 'camundaProject',
            resources: createResources([ 'C://camunda-project/foo.bpmn', 'C://camunda-project/nested/nested.bpmn' ])
          }
        },
        ...DEFAULT_ITEMS
      ]);

      // then
      expect(camundaProjects.hasOpen()).to.be.true;
      expect(camundaProjects.getOpen().file.path).to.eql('C://camunda-project/.process-application');
      expect(camundaProjects.getItems()).to.have.length(1);

      expect(changedSpy).to.have.been.calledOnce;
    });


    it('should ignore nested project on <items-changed> (nested projects not supported)', function() {

      // given
      const rootProject = DEFAULT_ITEMS_CAMUNDA_PROJECT[0];
      const nestedProject = {
        file: {
          name: 'camunda.json',
          uri: 'file:///C:/camunda-project/nested/camunda.json',
          path: 'C://camunda-project/nested/camunda.json',
          dirname: 'C://camunda-project/nested',
          contents: '{}'
        },
        metadata: {
          type: 'camundaProject',
          resources: createResources([ 'C://camunda-project/nested/nested.bpmn' ])
        }
      };
      const nestedDiagram = {
        file: {
          name: 'nested.bpmn',
          uri: 'file:///C:/camunda-project/nested/nested.bpmn',
          path: 'C://camunda-project/nested/nested.bpmn',
          dirname: 'C://camunda-project/nested',
          contents: '<?xml version="1.0" encoding="UTF-8"?>'
        },
        metadata: {
          type: 'bpmn'
        }
      };

      camundaProjects.emit('items-changed', [ rootProject, nestedDiagram ]);
      camundaProjects.emit('activeTab-changed', { file: nestedDiagram.file });

      expect(camundaProjects.getOpen().file).to.equal(rootProject.file);

      const changedSpy = spy();

      camundaProjects.on('changed', changedSpy);

      // when
      // nested project file added while diagram in that folder stays active
      camundaProjects.emit('items-changed', [ rootProject, nestedProject, nestedDiagram ]);

      // then
      // parent project stays open (nested projects are not supported)
      expect(camundaProjects.getOpen().file).to.equal(rootProject.file);

      expect(changedSpy).to.have.been.calledOnce;
    });


    it('should prefer camunda.json over legacy marker in same directory', function() {

      // given
      const legacyProject = {
        file: {
          name: '.process-application',
          uri: 'file:///C:/camunda-project/.process-application',
          path: 'C://camunda-project/.process-application',
          dirname: 'C://camunda-project',
          contents: '{}'
        },
        metadata: {
          type: 'camundaProject',
          resources: createResources([ 'C://camunda-project/foo.bpmn', 'C://camunda-project/nested/nested.bpmn' ])
        }
      };

      // when, then
      // camunda.json indexed first
      camundaProjects.emit('items-changed', [ DEFAULT_ITEMS_CAMUNDA_PROJECT[0], legacyProject, ...DEFAULT_ITEMS ]);
      camundaProjects.emit('activeTab-changed', DEFAULT_ACTIVE_TAB);

      expect(camundaProjects.getOpen().file.name).to.eql('camunda.json');

      camundaProjects.emit('activeTab-changed', EMPTY_TAB);

      // legacy marker indexed first
      camundaProjects.emit('items-changed', [ legacyProject, DEFAULT_ITEMS_CAMUNDA_PROJECT[0], ...DEFAULT_ITEMS ]);
      camundaProjects.emit('activeTab-changed', DEFAULT_ACTIVE_TAB);

      expect(camundaProjects.getOpen().file.name).to.eql('camunda.json');
    });


    it('should switch to camunda.json added beside open legacy marker', function() {

      // given
      const legacyProject = {
        file: {
          name: '.process-application',
          uri: 'file:///C:/camunda-project/.process-application',
          path: 'C://camunda-project/.process-application',
          dirname: 'C://camunda-project',
          contents: '{}'
        },
        metadata: {
          type: 'camundaProject',
          resources: createResources([ 'C://camunda-project/foo.bpmn', 'C://camunda-project/nested/nested.bpmn' ])
        }
      };

      camundaProjects.emit('items-changed', [ legacyProject, ...DEFAULT_ITEMS ]);
      camundaProjects.emit('activeTab-changed', DEFAULT_ACTIVE_TAB);

      expect(camundaProjects.getOpen().file.name).to.eql('.process-application');
      expect(camundaProjects.getItems()).to.have.length(1);

      const changedSpy = spy();

      camundaProjects.on('changed', changedSpy);

      // when
      // camunda.json added next to the legacy marker (e.g. via File > New Project),
      // without a tab change
      camundaProjects.emit('items-changed', [ DEFAULT_ITEMS_CAMUNDA_PROJECT[0], legacyProject, ...DEFAULT_ITEMS ]);

      // then
      expect(camundaProjects.getOpen().file.name).to.eql('camunda.json');
      expect(camundaProjects.getItems()).to.have.length(1);

      expect(changedSpy).to.have.been.calledOnce;
    });

  });

  describe('<activeTab-changed>', function() {

    it('should open Camunda project on <activeTab-changed>', function() {

      // given
      const changedSpy = spy();

      camundaProjects.on('changed', changedSpy);

      camundaProjects.emit('items-changed', DEFAULT_ITEMS_CAMUNDA_PROJECT);

      expect(camundaProjects.hasOpen()).to.be.false;

      // when
      camundaProjects.emit('activeTab-changed', DEFAULT_ACTIVE_TAB);

      // then
      expect(camundaProjects.hasOpen()).to.be.true;
      expect(camundaProjects.getItems()).to.have.length(1);

      expect(changedSpy).to.have.been.calledOnce;
    });


    it('should open nearest Camunda project on <activeTab-changed>', function() {

      // given
      const rootProject = DEFAULT_ITEMS_CAMUNDA_PROJECT[0];
      const nestedProject = {
        file: {
          name: '.process-application',
          uri: 'file:///C:/camunda-project/nested/.process-application',
          path: 'C://camunda-project/nested/.process-application',
          dirname: 'C://camunda-project/nested',
          contents: '{}'
        },
        metadata: {
          type: 'camundaProject',
          resources: createResources([ 'C://camunda-project/nested/nested.bpmn' ])
        }
      };
      const nestedDiagram = {
        file: {
          name: 'nested.bpmn',
          uri: 'file:///C:/camunda-project/nested/nested.bpmn',
          path: 'C://camunda-project/nested/nested.bpmn',
          dirname: 'C://camunda-project/nested',
          contents: '<?xml version="1.0" encoding="UTF-8"?>'
        },
        metadata: {
          type: 'bpmn'
        }
      };

      camundaProjects.emit('items-changed', [ rootProject, nestedProject, nestedDiagram ]);

      // when
      camundaProjects.emit('activeTab-changed', { file: nestedDiagram.file });

      // then
      expect(camundaProjects.getOpen().file).to.equal(nestedProject.file);
      expect(camundaProjects.getItems()).to.eql([ nestedDiagram ]);
    });


    it('should close Camunda project on <activeTab-changed> (item not found)', function() {

      // given
      camundaProjects.emit('items-changed', [
        DEFAULT_ITEMS_CAMUNDA_PROJECT[0],
        DEFAULT_ITEMS_CAMUNDA_PROJECT[1]
      ]);
      camundaProjects.emit('activeTab-changed', DEFAULT_ACTIVE_TAB);

      expect(camundaProjects.hasOpen()).to.be.true;

      const changedSpy = spy();

      camundaProjects.on('changed', changedSpy);

      // when
      camundaProjects.emit('activeTab-changed', {
        file: DEFAULT_ITEMS_CAMUNDA_PROJECT[2].file
      });

      // then
      expect(camundaProjects.hasOpen()).to.be.false;
      expect(camundaProjects.getItems()).to.have.length(0);

      expect(changedSpy).to.have.been.calledOnce;
    });


    it('should close Camunda project on <activeTab-changed> (unsaved tab)', function() {

      // given
      camundaProjects.emit('items-changed', DEFAULT_ITEMS_CAMUNDA_PROJECT);
      camundaProjects.emit('activeTab-changed', DEFAULT_ACTIVE_TAB);

      expect(camundaProjects.hasOpen()).to.be.true;

      const changedSpy = spy();

      camundaProjects.on('changed', changedSpy);

      // when
      camundaProjects.emit('activeTab-changed', UNSAVED_TAB);

      // then
      expect(camundaProjects.hasOpen()).to.be.false;
      expect(camundaProjects.getItems()).to.have.length(0);

      expect(changedSpy).to.have.been.calledOnce;
    });


    it('should close Camunda project on <activeTab-changed> (empty tab)', function() {

      // given
      camundaProjects.emit('items-changed', DEFAULT_ITEMS_CAMUNDA_PROJECT);
      camundaProjects.emit('activeTab-changed', DEFAULT_ACTIVE_TAB);

      expect(camundaProjects.hasOpen()).to.be.true;

      const changedSpy = spy();

      camundaProjects.on('changed', changedSpy);

      // when
      camundaProjects.emit('activeTab-changed', EMPTY_TAB);

      // then
      expect(camundaProjects.hasOpen()).to.be.false;
      expect(camundaProjects.getItems()).to.have.length(0);

      expect(changedSpy).to.have.been.calledOnce;
    });

  });


  describe('project resources', function() {

    let foo, excluded;

    beforeEach(function() {
      foo = DEFAULT_ITEMS[0];
      excluded = createItem('excluded.bpmn', 'bpmn');
    });

    function createProject(resources) {
      return {
        file: DEFAULT_ITEMS_CAMUNDA_PROJECT[0].file,
        metadata: { type: 'camundaProject', resources }
      };
    }

    function createItem(name, type) {
      return {
        file: {
          name,
          path: `C://camunda-project/${ name }`,
          dirname: 'C://camunda-project'
        },
        metadata: type ? { type } : null
      };
    }


    it('should not include excluded file located in project directory', function() {

      // given
      const project = createProject(createResources([ foo.file.path ]));

      // when
      camundaProjects.emit('items-changed', [ project, foo, excluded ]);
      camundaProjects.emit('activeTab-changed', DEFAULT_ACTIVE_TAB);

      // then
      expect(camundaProjects.getItems()).to.eql([ foo ]);
    });


    it('should not open project for excluded file', function() {

      // given
      const project = createProject(createResources([ foo.file.path ]));

      camundaProjects.emit('items-changed', [ project, foo, excluded ]);

      // when
      camundaProjects.emit('activeTab-changed', { file: excluded.file });

      // then
      expect(camundaProjects.hasOpen()).to.be.false;
    });


    it('should close project once active file is excluded', function() {

      // given
      camundaProjects.emit('items-changed', [ createProject(createResources([ foo.file.path ])), foo ]);
      camundaProjects.emit('activeTab-changed', DEFAULT_ACTIVE_TAB);

      // when
      camundaProjects.emit('items-changed', [ createProject(createResources([])), foo ]);

      // then
      expect(camundaProjects.hasOpen()).to.be.false;
    });


    it('should list files not indexed', function() {

      // given
      const prompt = 'C://camunda-project/prompt.md';

      camundaProjects.emit('items-changed', [ createProject(createResources([ foo.file.path, prompt ])), foo ]);

      // when
      camundaProjects.emit('activeTab-changed', DEFAULT_ACTIVE_TAB);

      // then
      expect(camundaProjects.getFiles().map(item => item.file.path)).to.eql([ foo.file.path, prompt ]);
    });


    it('should not deploy what the Modeler can not process (default scan)', function() {

      // given
      // processing fails for a Camunda 7 BPMN file
      const camunda7 = createItem('camunda7.bpmn', null);
      const notProcessed = 'C://camunda-project/new.dmn';

      camundaProjects.emit('items-changed', [
        createProject(createResources([ foo.file.path, camunda7.file.path, notProcessed ])),
        foo,
        camunda7
      ]);

      // when
      camundaProjects.emit('activeTab-changed', DEFAULT_ACTIVE_TAB);

      // then
      expect(camundaProjects.getResourceConfigs()).to.eql([
        { path: foo.file.path, type: 'bpmn' },
        { path: notProcessed, type: 'dmn' }
      ]);
    });


    it('should deploy files selected by deployResources as is', function() {

      // given
      const camunda7 = createItem('camunda7.bpmn', null);
      const prompt = 'C://camunda-project/prompt.md';

      camundaProjects.emit('items-changed', [
        createProject({ ...createResources([ foo.file.path, camunda7.file.path, prompt ]), explicit: true }),
        foo,
        camunda7
      ]);

      // when
      camundaProjects.emit('activeTab-changed', DEFAULT_ACTIVE_TAB);

      // then
      expect(camundaProjects.getResourceConfigs()).to.eql([
        { path: foo.file.path, type: 'bpmn' },
        { path: camunda7.file.path, type: 'bpmn' },
        { path: prompt, type: 'resource' }
      ]);
    });

  });


  describe('error handling', function() {

    it('should open Camunda project on <items-changed> (parse error)', function() {

      // given
      const changedSpy = spy();

      camundaProjects.on('changed', changedSpy);

      camundaProjects.emit('activeTab-changed', DEFAULT_ACTIVE_TAB);

      expect(camundaProjects.hasOpen()).to.be.false;

      // when
      camundaProjects.emit('items-changed', DEFAULT_ITEMS_CAMUNDA_PROJECT_PARSE_ERROR);

      // then
      // project stays open to report the error, cf. `metadata.resources.error`
      expect(camundaProjects.hasOpen()).to.be.true;

      expect(changedSpy).to.have.been.calledOnce;
      expect(camundaProjects.getError()).to.eql('Invalid camunda.json');
    });

  });


  describe('events', function() {

    it('should allow to subscribe and unsubscribe', function() {

      // given
      const callback = spy();

      // when
      camundaProjects.on('event', callback);
      camundaProjects.emit('event');

      // then
      expect(callback).to.have.been.calledOnce;

      // and when
      callback.resetHistory();
      camundaProjects.off('event', callback);
      camundaProjects.emit('event');

      // then
      expect(callback).not.to.have.been.called;
    });
  });

});

const DEFAULT_ITEMS = [
  {
    file: {
      name: 'foo.bpmn',
      uri: 'file:///C:/camunda-project/foo.bpmn',
      path: 'C://camunda-project/foo.bpmn',
      dirname: 'C://camunda-project',
      contents: '<?xml version="1.0" encoding="UTF-8"?>'
    },
    metadata: {
      type: 'bpmn'
    }
  },
  {
    file: {
      name: 'bar.bpmn',
      uri: 'file:///C:/bar.bpmn',
      path: 'C://bar.bpmn',
      dirname: 'C://',
      contents: '<?xml version="1.0" encoding="UTF-8"?>'
    },
    metadata: {
      type: 'bpmn'
    }
  }
];

const DEFAULT_ITEMS_CAMUNDA_PROJECT = [
  {
    file: {
      name: 'camunda.json',
      uri: 'file:///C:/camunda-project/camunda.json',
      path: 'C://camunda-project/camunda.json',
      dirname: 'C://camunda-project',
      contents: '{}'
    },
    metadata: {
      type: 'camundaProject',
      resources: createResources([ 'C://camunda-project/foo.bpmn', 'C://camunda-project/nested/nested.bpmn' ])
    }
  },
  ...DEFAULT_ITEMS
];

const DEFAULT_ITEMS_CAMUNDA_PROJECT_PARSE_ERROR = [
  {
    file: {
      name: 'camunda.json',
      uri: 'file:///C:/camunda-project/camunda.json',
      path: 'C://camunda-project/camunda.json',
      dirname: 'C://camunda-project',
      contents: '{'
    },
    metadata: {
      type: 'camundaProject',
      resources: createResources([], 'Invalid camunda.json')
    }
  },
  ...DEFAULT_ITEMS
];

const DEFAULT_ACTIVE_TAB = {
  file: {
    ...DEFAULT_ITEMS[0].file
  }
};

const UNSAVED_TAB = {
  file: {
    path: null,
    contents: '<?xml version="1.0" encoding="UTF-8"?>'
  }
};

const EMPTY_TAB = {
  file: null
};


// helpers //////////

function createResources(selected, error = null) {
  return {
    explicit: false,
    selected,
    error
  };
}
