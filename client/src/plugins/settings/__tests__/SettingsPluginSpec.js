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
import React from 'react';
import sinon from 'sinon';

import { act, fireEvent, render, screen, within } from '@testing-library/react';

import { useFormikContext } from 'formik';

import SettingsPlugin from '../SettingsPlugin';
import Settings from '../../../app/Settings';
import Flags from '../../../util/Flags';


describe('SettingsPlugin', function() {

  let clock;

  beforeEach(function() {
    clock = sinon.useFakeTimers({ toFake: [ 'setTimeout', 'clearTimeout', 'Date' ] });
    Flags.reset();
  });

  afterEach(function() {
    clock.restore();
    Flags.reset();
  });


  it('should render', async function() {

    // when
    await renderSettings();

    // then
    expect(screen.getByRole('dialog')).to.exist;
    expect(screen.getByRole('heading', { name: /^Element template sources\s*Camunda 8 only/ })).to.exist;
    expect(screen.getByText('Fetch element templates from these sources, in addition to local templates.')).to.exist;
    expect(screen.getByRole('switch', { name: 'Camunda connectors' }).getAttribute('aria-checked')).to.equal('true');
    expect(screen.queryByRole('checkbox', { name: /Disable Camunda connector templates/ })).not.to.exist;
  });


  it('should link source configuration documentation', async function() {

    // given
    await renderSettings();

    // then
    expect(screen.getAllByRole('link').some(link => {
      const url = new URL(link.href);

      return url.pathname.endsWith('/element-templates/configuring-templates/') &&
        url.hash === '#remote-template-sources';
    })).to.be.true;
  });


  [ [], [ { name: 'A', url: 'https://example.com/a', enabled: true }, { url: 'http://internal.example/b' } ] ].forEach(sources => {
    it(`should not save or require restart for unchanged sources (${ sources.length })`, async function() {

      // given
      const { saved, reopen } = await renderSettings({ 'app.customTemplateSources': sources });

      // when
      await flushSave();
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
      act(reopen);
      await flushSave();

      // then
      expect(saved).not.to.have.been.called;
      expect(screen.queryByText(/Restart the modeler to apply/)).not.to.exist;
      expect(screen.getAllByRole('switch')).to.have.length(sources.length + 1);
    });
  });


  it('should persist added and removed sources with a restart notice', async function() {

    // given
    const { settings, saved, reopen, restart } = await renderSettings({
      'app.customTemplateSources': [ { name: 'A', url: 'https://example.com/a', enabled: true } ]
    });
    await flushSave();

    // when
    fireEvent.click(screen.getByRole('button', { name: 'Add source' }));
    const dialog = getDialogs()[1];
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Name' }), { target: { value: 'B' } });
    fireEvent.change(within(dialog).getByRole('textbox', { name: /^Index URL/ }), { target: { value: 'http://internal.example/b' } });
    await flushSave();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));

    // submit and save
    await flushSave();
    await flushSave();

    // then
    expect(getDialogs()).to.have.length(1);
    expect(settings.get('app.customTemplateSources')).to.eql([
      { name: 'A', url: 'https://example.com/a', enabled: true },
      { name: 'B', url: 'http://internal.example/b', enabled: true }
    ]);
    expect(saved).to.have.been.calledOnce;
    expect(screen.getByText(/Restart the modeler to apply/)).to.exist;
    expect(settings.get('app.disableConnectorTemplates')).to.be.false;

    // when
    fireEvent.keyDown(screen.getByRole('button', { name: 'Options for A' }), { key: 'Enter' });
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove' }));
    await flushSave();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    act(reopen);
    await flushSave();

    // then
    const expected = [ { name: 'B', url: 'http://internal.example/b', enabled: true } ];
    expect(settings.get('app.customTemplateSources')).to.eql(expected);
    expect(saved).to.have.been.calledTwice;
    expect(saved.lastCall.args[1]).to.eql({ 'app.customTemplateSources': expected });
    expect(screen.getByRole('switch', { name: 'B' }).getAttribute('aria-checked')).to.equal('true');

    // when
    fireEvent.click(screen.getByRole('button', { name: 'Restart now.' }));

    // then
    expect(restart).to.have.been.calledWith('restart-modeler');
  });


  it('should close only the add dialog on Escape', async function() {

    // given
    await renderSettings();
    fireEvent.click(screen.getByRole('button', { name: 'Add source' }));
    expect(getDialogs()).to.have.length(2);

    // when
    fireEvent.keyDown(document, { key: 'Escape' });

    // then
    expect(getDialogs()).to.have.length(1);

    // when
    fireEvent.keyDown(document, { key: 'Escape' });

    // then
    expect(screen.queryByRole('dialog')).not.to.exist;
  });


  it('should toggle a custom source', async function() {

    // given
    const { settings } = await renderSettings({
      'app.customTemplateSources': [ { name: 'A', url: 'https://example.com/a', enabled: true } ]
    });

    // when
    fireEvent.click(screen.getByRole('switch', { name: 'A' }));
    await flushSave();

    // then
    expect(settings.get('app.customTemplateSources')).to.eql([
      { name: 'A', url: 'https://example.com/a', enabled: false }
    ]);
    expect(screen.getByText(/Restart the modeler to apply/)).to.exist;
  });


  [ false, true ].forEach(disabled => {
    it(`should toggle Camunda connectors (disabled=${ disabled })`, async function() {

      // given
      const { settings } = await renderSettings({ 'app.disableConnectorTemplates': disabled });
      const toggle = screen.getByRole('switch', { name: 'Camunda connectors' });
      expect(toggle.getAttribute('aria-checked')).to.equal(String(!disabled));

      // when
      fireEvent.click(toggle);
      await flushSave();

      // then
      expect(settings.get('app.disableConnectorTemplates')).to.equal(!disabled);
      expect(toggle.getAttribute('aria-checked')).to.equal(String(disabled));
      expect(screen.getByText(/Restart the modeler to apply/)).to.exist;
    });
  });


  it('should show a setting changed elsewhere', async function() {

    // given
    const { settings } = await renderSettings({ 'app.disableConnectorTemplates': false });

    // when
    act(() => settings.set({ 'app.disableConnectorTemplates': true }));

    // then
    expect(screen.getByRole('switch', { name: 'Camunda connectors' }).getAttribute('aria-checked')).to.equal('false');
  });


  [ true, false ].forEach(flag => {
    it(`should lock only Camunda connectors when flagged (${ flag })`, async function() {

      // given
      Flags.init({ 'disable-connector-templates': flag });
      const { settings, saved } = await renderSettings({
        'app.disableConnectorTemplates': !flag,
        'app.customTemplateSources': [ { name: 'A', url: 'https://example.com/a', enabled: true } ]
      });
      await flushSave();
      const toggle = screen.getByRole('switch', { name: 'Camunda connectors' });

      // then
      expect(toggle.disabled).to.be.true;
      expect(toggle.getAttribute('aria-checked')).to.equal(String(!flag));
      expect(screen.getByText('disable-connector-templates', { selector: 'code' })).to.exist;
      expect(saved).not.to.have.been.called;

      // when
      fireEvent.click(screen.getByRole('switch', { name: 'A' }));
      await flushSave();

      // then
      expect(settings.get('app.customTemplateSources')).to.eql([
        { name: 'A', url: 'https://example.com/a', enabled: false }
      ]);
      expect(saved.lastCall.args[1]['app.disableConnectorTemplates']).to.equal(!flag);
    });
  });


  it('should persist a number override as a number', async function() {

    // given
    const schema = {
      id: 'test',
      title: 'Test settings',
      properties: {
        'test.maxItems': {
          type: 'number',
          label: 'Max Items',
          default: 7
        }
      }
    };

    const { settings, saved } = await renderSettings({}, schema);

    const field = screen.getByLabelText('Max Items');

    // when
    fireEvent.change(field, { target: { value: '42' } });
    await flushSave();

    // then
    expect(settings.get('test.maxItems')).to.equal(42);
    expect(saved.lastCall.args[ 1 ]).to.eql({ 'test.maxItems': 42 });
  });


  it('should show a zero number value', async function() {

    // given
    const schema = {
      id: 'test',
      title: 'Test settings',
      properties: {
        'test.maxItems': {
          type: 'number',
          label: 'Max Items',
          default: 7
        }
      }
    };

    const { settings } = await renderSettings({ 'test.maxItems': 0 }, schema);

    const field = screen.getByLabelText('Max Items');

    // then
    expect(field.value).to.equal('0');

    // when
    fireEvent.change(field, { target: { value: '3' } });
    await flushSave();

    // then
    expect(settings.get('test.maxItems')).to.equal(3);
  });


  it('should remove a cleared number override', async function() {

    // given
    const schema = {
      id: 'test',
      title: 'Test settings',
      properties: {
        'test.maxItems': {
          type: 'number',
          label: 'Max Items',
          default: 7
        }
      }
    };

    const { settings, reopen } = await renderSettings({ 'test.maxItems': 42 }, schema);

    const field = screen.getByLabelText('Max Items');

    // assume
    expect(field.value).to.equal('42');

    // when
    fireEvent.change(field, { target: { value: '' } });
    await flushSave();

    // then
    expect(settings.get('test.maxItems')).to.equal(7);

    // when
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    act(reopen);
    await flushSave();

    // then
    expect(screen.getByLabelText('Max Items').value).to.equal('');
  });


  it('should drop an unparsable persisted number', async function() {

    // given
    const schema = {
      id: 'test',
      title: 'Test settings',
      properties: {
        'test.maxItems': {
          type: 'number',
          label: 'Max Items',
          default: 7
        }
      }
    };

    const { settings } = await renderSettings({ 'test.maxItems': 'abc' }, schema);

    // when
    await flushSave();

    // then
    expect(settings.get('test.maxItems')).to.equal(7);
  });


  it('should not remove a cleared non-number override', async function() {

    // given
    function ClearButton() {
      const { setFieldValue } = useFormikContext();

      return (
        <button type="button" onClick={ () => setFieldValue('test.label', undefined) }>
          Clear
        </button>
      );
    }

    const schema = {
      id: 'test',
      title: 'Test settings',
      properties: {
        'test.label': {
          type: 'custom',
          component: ClearButton,
          label: 'Label',
          default: 'default'
        }
      }
    };

    const { settings, saved } = await renderSettings({ 'test.label': 'custom' }, schema);

    // when
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    await flushSave();

    // then
    expect(saved).not.to.have.been.called;
    expect(settings.get('test.label')).to.equal('custom');
  });


  async function flushSave() {
    await act(async () => {
      await clock.tickAsync(250);
    });
  }
});


// helpers //////////

const noop = () => {};

/**
 * All open dialogs; an open dialog hides the dialog underneath from the
 * accessibility tree.
 */
function getDialogs() {
  return screen.getAllByRole('dialog', { hidden: true });
}

async function renderSettings(values = {}, schema) {
  const saved = sinon.spy();
  const settings = new Settings({ config: { get: () => values, set: saved } });

  // Let the real Settings provider finish loading before the modal is opened.
  await Promise.resolve();

  if (schema) {
    settings.register(schema);
  }

  let open;
  const subscribe = (_, cb) => {
    open = cb;
    return { cancel: noop };
  };
  const restart = sinon.spy();

  render(<SettingsPlugin
    subscribe={ subscribe }
    triggerAction={ restart }
    emit={ noop }
    _getGlobal={ () => settings }
  />);

  const reopen = () => open({});
  act(reopen);

  return { settings, saved, reopen, restart };
}
