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

import React from 'react';

import {
  render,
  fireEvent,
  screen,
  waitFor
} from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';

import { Formik } from 'formik';
import { SettingsForm, validateProperties } from '../SettingsForm';

describe('SettingsForm', function() {

  it('should render', function() {

    // when
    const { container } = createSettingsForm();

    // then
    expect(container).to.exist;
  });


  describe('should render form fields', function() {

    it('text input', function() {

      // given
      const schema = [ {
        properties: {
          'test.text': {
            type: 'text',
            label: 'Text Input'
          }
        }
      } ];

      // when
      const { container } = createSettingsForm({ schema });

      // then
      const field = container.querySelector('input[type="text"]');
      expect(field).to.exist;
    });


    it('password input', function() {

      // given
      const schema = [ {
        properties: {
          'test.password': {
            type: 'password',
            label: 'Password Input'
          }
        }
      } ];

      // when
      const { container } = createSettingsForm({ schema });

      // then
      const field = container.querySelector('input[type="password"]');
      expect(field).to.exist;
    });


    it('checkbox', function() {

      // given
      const schema = [ {
        properties: {
          'test.boolean': {
            type: 'boolean',
            label: 'Checkbox'
          }
        }
      } ];

      // when
      const { getByRole } = createSettingsForm({ schema });

      // then
      expect(getByRole('checkbox', { name: 'Checkbox' })).to.exist;
    });


    it('select', function() {

      // given
      const schema = [ {
        properties: {
          'test.select': {
            type: 'select',
            label: 'Select',
            options: [
              { label: 'One', value: 'one' },
              { label: 'Two', value: 'two' }
            ]
          }
        }
      } ];

      // when
      const { getByRole } = createSettingsForm({ schema });

      // then
      expect(getByRole('combobox', { name: 'Select' })).to.exist;
    });


    it('radio', function() {

      // given
      const schema = [ {
        properties: {
          'test.radio': {
            type: 'radio',
            label: 'Radio',
            options: [
              { label: 'One', value: 'one' },
              { label: 'Two', value: 'two' }
            ]
          }
        }
      } ];

      // when
      const { getByRole } = createSettingsForm({ schema });

      // then
      expect(getByRole('radiogroup', { name: 'Radio' })).to.exist;
    });


    it('number input', function() {

      // given
      const schema = [ {
        properties: {
          'test.number': {
            type: 'number',
            label: 'Number Input'
          }
        }
      } ];

      // when
      const { container } = createSettingsForm({ schema });

      // then
      const field = container.querySelector('input[type="number"]');
      expect(field).to.exist;
    });
  });

  describe('values', function() {

    it('should show initial values', async function() {

      // given
      const schema = [ {
        properties: {
          'test.text': {
            type: 'text',
            label: 'Text Input'
          },
          'test.boolean': {
            type: 'boolean',
            label: 'Checkbox'
          },
          'test.select': {
            type: 'select',
            label: 'Select',
            options: [
              { label: 'One', value: 'one' },
              { label: 'Two', value: 'two' }
            ]
          },
          'test.radio': {
            type: 'radio',
            label: 'Radio',
            options: [
              { label: 'One', value: 'one' },
              { label: 'Two', value: 'two' }
            ]
          }
        }
      } ];

      // when
      const { getByLabelText, getByRole } = createSettingsForm({
        schema,
        initialValues: {
          'test': {
            'text': 'Hello World',
            'boolean': true,
            'select': 'two',
            'radio': 'two'
          }
        }
      });

      // then
      await waitFor(() => {
        expect(getByLabelText('Text Input').value).to.equal('Hello World');
        expect(getByRole('checkbox', { name: 'Checkbox' }).getAttribute('aria-checked')).to.equal('true');
        expect(getByRole('combobox', { name: 'Select' }).textContent).to.equal('Two');
        expect(getByRole('radio', { name: 'Two' }).getAttribute('aria-checked')).to.equal('true');
      });
    });


    it('should show initial number value', async function() {

      // given
      const schema = [ {
        properties: {
          'test.number': {
            type: 'number',
            label: 'Number Input'
          }
        }
      } ];

      // when
      const { getByLabelText } = createSettingsForm({
        schema,
        initialValues: {
          'test': {
            'number': 42
          }
        }
      });

      // then
      await waitFor(() => {
        expect(getByLabelText('Number Input').value).to.equal('42');
      });
    });


    it('should show initial zero number value', async function() {

      // given
      const schema = [ {
        properties: {
          'test.number': {
            type: 'number',
            label: 'Number Input'
          }
        }
      } ];

      // when
      const { getByLabelText } = createSettingsForm({
        schema,
        initialValues: {
          'test': {
            'number': 0
          }
        }
      });

      // then
      await waitFor(() => {
        expect(getByLabelText('Number Input').value).to.equal('0');
      });
    });


    it('should show zero number value after entering it', async function() {

      // given
      const onChange = sinon.spy();
      const schema = [ {
        properties: {
          'test.number': {
            type: 'number',
            label: 'Number Input'
          }
        }
      } ];

      const { container } = createSettingsForm({ schema, initialValues: { test: {} }, onChange });

      const field = container.querySelector('input[id="test.number"]');

      // when
      fireEvent.change(field, { target: { value: '0' } });

      // then
      await waitFor(() => {
        expect(onChange).to.have.been.called;
        expect(onChange.lastCall.args[ 0 ].test.number).to.equal(0);
        expect(field.value).to.equal('0');
      });
    });


    it('should store the value as number', async function() {

      // given
      const onChange = sinon.spy();
      const schema = [ {
        properties: {
          'test.number': {
            type: 'number',
            label: 'Number Input'
          }
        }
      } ];

      const { container } = createSettingsForm({ schema, initialValues: { test: {} }, onChange });

      const field = container.querySelector('input[id="test.number"]');

      // when
      fireEvent.change(field, { target: { value: '42' } });

      // then
      await waitFor(() => {
        expect(onChange).to.have.been.called;
        expect(onChange.lastCall.args[ 0 ].test.number).to.equal(42);
      });
    });


    it('should store undefined when the number input is cleared', async function() {

      // given
      const onChange = sinon.spy();
      const schema = [ {
        properties: {
          'test.number': {
            type: 'number',
            label: 'Number Input',
            default: 42
          }
        }
      } ];

      const { container } = createSettingsForm({
        schema,
        initialValues: { test: { number: 42 } },
        onChange
      });

      const field = container.querySelector('input[id="test.number"]');

      // when
      fireEvent.change(field, { target: { value: '' } });

      // then
      await waitFor(() => {
        expect(onChange).to.have.been.called;
        expect(onChange.lastCall.args[ 0 ].test.number).to.be.undefined;
      });
    });


    it('should preserve incremental decimal input', async function() {

      // given
      const onChange = sinon.spy();
      const schema = [ {
        properties: {
          'test.number': {
            type: 'number',
            label: 'Number Input'
          }
        }
      } ];

      const { getByLabelText } = createSettingsForm({ schema, initialValues: { test: {} }, onChange });

      const field = getByLabelText('Number Input');

      // when
      await userEvent.type(field, '1.205');

      // then
      await waitFor(() => {
        expect(field.value).to.equal('1.205');
        expect(onChange.lastCall.args[ 0 ].test.number).to.equal(1.205);
      });
    });


    it('should not reset the input on intermediate invalid input', async function() {

      // given
      const onChange = sinon.spy();
      const schema = [ {
        properties: {
          'test.number': {
            type: 'number',
            label: 'Number Input',
            default: 42
          }
        }
      } ];

      const { getByLabelText } = createSettingsForm({
        schema,
        initialValues: { test: { number: 42 } },
        onChange
      });

      const field = getByLabelText('Number Input');

      await waitFor(() => {
        expect(onChange).to.have.been.called;
      });

      const callCount = onChange.callCount;

      // browser reports no value while typing intermediate input such as "-"
      Object.defineProperty(field, 'validity', {
        configurable: true,
        get: () => ({ badInput: true })
      });

      // when
      fireEvent.change(field, { target: { value: '' } });

      // then
      expect(onChange.callCount).to.equal(callCount);
      expect(onChange.lastCall.args[ 0 ].test.number).to.equal(42);

      // the input must not snap back to the previous value,
      // so the user can replace "42" with "-5"
      expect(field.value).to.equal('');

      delete field.validity;

      // when
      fireEvent.change(field, { target: { value: '-5' } });

      // then
      await waitFor(() => {
        expect(onChange.lastCall.args[ 0 ].test.number).to.equal(-5);
      });
    });
  });

  describe('sections', function() {

    it('should render section description when provided', function() {

      // given
      const schema = [ {
        title: 'Test Section',
        description: 'This is a test section description',
        properties: {
          'test.text': {
            type: 'text',
            label: 'Text Input'
          }
        }
      } ];

      // when
      const { getByText } = createSettingsForm({ schema });

      // then
      expect(getByText('This is a test section description')).to.exist;
    });


    it('should group properties by section when sections are defined', function() {

      // given
      const schema = {
        app: {
          id: 'app',
          order: 0,
          sections: {
            general: {
              title: 'General Settings'
            },
            versions: {
              title: 'Version Settings',
              description: 'Configure default versions'
            }
          },
          properties: {
            'app.enableFeature': {
              type: 'boolean',
              label: 'Enable Feature',
              section: 'general'
            },
            'app.version': {
              type: 'select',
              label: 'Version',
              options: [
                { label: 'v1', value: '1' },
                { label: 'v2', value: '2' }
              ],
              section: 'versions'
            }
          }
        }
      };

      // when
      const { getByText, getByLabelText } = createSettingsForm({ schema });

      // then
      expect(getByText('General Settings')).to.exist;
      expect(getByText('Version Settings')).to.exist;
      expect(getByText('Configure default versions')).to.exist;
      expect(getByLabelText('Enable Feature')).to.exist;
      expect(getByLabelText('Version')).to.exist;
    });


    it('should render section documentation link when provided', function() {

      // given
      const schema = {
        app: {
          id: 'app',
          sections: {
            general: {
              title: 'General Settings',
              documentationUrl: 'https://docs.camunda.io/general'
            },
            other: {
              title: 'Other Settings'
            }
          },
          properties: {
            'app.enableFeature': {
              type: 'boolean',
              label: 'Enable Feature',
              section: 'general'
            },
            'app.name': {
              type: 'text',
              label: 'Name',
              section: 'other'
            }
          }
        }
      };

      // when
      const { getByRole } = createSettingsForm({ schema });

      // then
      expect(getByRole('heading', { name: /^General Settings/ }).querySelector('a').href).to.equal('https://docs.camunda.io/general');
      expect(getByRole('heading', { name: /^Other Settings/ }).querySelector('a')).not.to.exist;
    });


    it('should not render hidden properties', function() {

      // given
      const schema = {
        app: {
          id: 'app',
          title: 'Application',
          properties: {
            'app.visible': {
              type: 'boolean',
              label: 'Visible'
            },
            'app.hidden': {
              type: 'boolean',
              label: 'Hidden',
              hidden: true
            }
          }
        }
      };

      // when
      const { queryByLabelText } = createSettingsForm({ schema });

      // then
      expect(queryByLabelText(/^Visible/)).to.exist;
      expect(queryByLabelText(/^Hidden/)).not.to.exist;
    });


    it('should render single section when sections are not defined', function() {

      // given
      const schema = {
        app: {
          id: 'app',
          title: 'App Settings',
          order: 0,
          properties: {
            'app.enableFeature': {
              type: 'boolean',
              label: 'Enable Feature'
            },
            'app.name': {
              type: 'text',
              label: 'Name'
            }
          }
        }
      };

      // when
      const { getByText, getByLabelText } = createSettingsForm({ schema });

      // then
      expect(getByText('App Settings')).to.exist;
      expect(getByLabelText('Enable Feature')).to.exist;
      expect(getByLabelText('Name')).to.exist;
    });


    it('should render properties without section assignment in default section', function() {

      // given
      const schema = {
        app: {
          id: 'app',
          order: 0,
          sections: {
            default: {
              title: 'General Settings',
              description: 'General application settings'
            },
            advanced: {
              title: 'Advanced Settings',
              description: 'Advanced configuration options'
            },
            versions: {
              title: 'Version Settings'
            }
          },
          properties: {

            // no section - should go to default
            'app.enableFeature': {
              type: 'boolean',
              label: 'Enable Feature'
            },
            'app.name': {
              type: 'text',
              label: 'Name',
              section: 'default'
            },
            'app.debugMode': {
              type: 'boolean',
              label: 'Debug Mode',
              section: 'advanced'
            },
            'app.version': {
              type: 'select',
              label: 'Version',
              options: [
                { label: 'v1', value: '1' },
                { label: 'v2', value: '2' }
              ],
              section: 'versions'
            }
          }
        }
      };

      // when
      const { getByText, getByLabelText } = createSettingsForm({ schema });

      // then
      expect(getByText('General Settings')).to.exist;
      expect(getByText('Advanced Settings')).to.exist;
      expect(getByText('Version Settings')).to.exist;

      expect(getByText('General application settings')).to.exist;
      expect(getByText('Advanced configuration options')).to.exist;

      expect(getByLabelText('Enable Feature')).to.exist;
      expect(getByLabelText('Name')).to.exist;
      expect(getByLabelText('Debug Mode')).to.exist;
      expect(getByLabelText('Version')).to.exist;
    });

    it('should order sections across groups', function() {

      // given
      const schema = {
        app: {
          id: 'app',
          order: 0,
          sections: {
            general: {
              title: 'General Settings'
            },
            templates: {
              title: 'Template Settings',
              order: 2
            }
          },
          properties: {
            'app.enableFeature': {
              type: 'boolean',
              label: 'Enable Feature',
              section: 'general'
            },
            'app.templates': {
              type: 'boolean',
              label: 'Templates',
              section: 'templates'
            }
          }
        },
        connections: {
          id: 'connections',
          title: 'Connection Settings',
          order: 1,
          properties: {
            'connections.enabled': {
              type: 'boolean',
              label: 'Enabled'
            }
          }
        }
      };

      // when
      const { container } = createSettingsForm({ schema });

      // then
      const titles = Array.from(container.querySelectorAll('h3')).map(el => el.textContent);

      expect(titles).to.eql([
        'General Settings',
        'Connection Settings',
        'Template Settings'
      ]);
    });

  });


  describe('conditional fields', function() {

    it('should show field if condition "equals true" is met', function() {

      // given
      const schema = [ {
        properties: {
          'test.checkbox': {
            type: 'boolean',
            label: 'Checkbox'
          },
          'test.text': {
            type: 'text',
            label: 'Text Input',
            condition: { property: 'checkbox', equals: true }
          }
        }
      } ];

      const { container } = createSettingsForm({
        schema,
        initialValues: {
          'test': {
            'checkbox': false
          }
        }
      });

      // assume
      let textField = container.querySelector('[id="test.text"]');
      expect(textField).to.not.exist;

      // when
      fireEvent.click(container.querySelector('[id="test.checkbox"]'));

      // then
      textField = container.querySelector('[id="test.text"]');
      expect(textField).to.exist;
    });


    it('should support referencing other sections', function() {

      // given
      const schema = [
        {
          id: 'otherSection',
          properties: {
            'otherSection.checkbox': {
              type: 'boolean',
              label: 'Checkbox'
            },
          }
        },
        {
          id:'test',
          properties: {

            'test.text': {
              type: 'text',
              label: 'Text Input',
              condition: { property: 'otherSection.checkbox', equals: true }
            }
          }
        }
      ];

      const { container } = createSettingsForm({
        schema,
        initialValues: {
          'otherSection': {
            'checkbox': false
          }
        }
      });

      // assume
      let textField = container.querySelector('[id="test.text"]');
      expect(textField).to.not.exist;

      // when
      fireEvent.click(container.querySelector('[id="otherSection.checkbox"]'));

      // then
      textField = container.querySelector('[id="test.text"]');
      expect(textField).to.exist;
    });


    it('should show field if condition "equals string" is met', function() {

      // given
      const schema = [ {
        properties: {
          'test.text': {
            type: 'text',
            label: 'Text to check'
          },
          'test.conditionalText': {
            type: 'text',
            label: 'shown if text is "show"',
            condition: { property: 'text', equals: 'show' }
          }
        }
      } ];

      const { container } = createSettingsForm({
        schema,
        initialValues: {
          'test': {
            'text': ''
          }
        }
      });

      // assume
      let conditionalText = container.querySelector('[id="test.conditionalText"]');
      expect(conditionalText).to.not.exist;

      // when
      fireEvent.change(container.querySelector('[id="test.text"]'), { target: { value: 'show' } });

      // then
      conditionalText = container.querySelector('[id="test.conditionalText"]');
      expect(conditionalText).to.exist;
    });


    it('should show field if condition "oneOf" is met', async function() {

      // given
      const schema = [ {
        properties: {
          'test.select': {
            type: 'select',
            label: 'Environment',
            options: [
              { label: 'Development', value: 'dev' },
              { label: 'Staging', value: 'staging' },
              { label: 'Production', value: 'prod' }
            ]
          },
          'test.conditionalText': {
            type: 'text',
            label: 'shown if select is "dev" or "staging"',
            condition: {
              property: 'select',
              oneOf: [ 'dev', 'staging' ]
            }
          }
        }
      } ];

      const { container } = createSettingsForm({
        schema,
        initialValues: {
          'test': {
            'select': 'prod'
          }
        }
      });

      // assume
      let conditionalTextField = container.querySelector('[id="test.conditionalText"]');
      expect(conditionalTextField).to.not.exist;

      // when
      await selectOption(container.querySelector('[id="test.select"]'), 'Staging');

      // then
      conditionalTextField = container.querySelector('[id="test.conditionalText"]');
      expect(conditionalTextField).to.exist;
    });


    it('should show field if allMatch condition is met', function() {

      // given
      const schema = [ {
        properties: {
          'test.checkbox': {
            type: 'boolean',
            label: 'Checkbox'
          },
          'test.radio': {
            type: 'radio',
            label: 'Radio',
            options: [
              { label: 'One', value: 'one' },
              { label: 'Two', value: 'two' },
              { label: 'Three', value: 'three' }
            ]
          },
          'test.conditionalText': {
            type: 'text',
            label: 'shown if allMatch (equals&oneOf) conditions are met',
            condition: {
              allMatch: [
                { property: 'checkbox', equals: true },
                { property: 'radio', oneOf: [ 'one', 'three' ] }
              ]
            }
          }
        }
      } ];

      const { container } = createSettingsForm({
        schema,
        initialValues: {
          'test': {
            'checkbox': false,
            'radio': 'one'
          }
        }
      });

      // assume
      let conditionalTextField = container.querySelector('[id="test.conditionalText"]');
      expect(conditionalTextField).to.not.exist;

      // when
      fireEvent.click(container.querySelector('[id="test.checkbox"]'));

      // then
      conditionalTextField = container.querySelector('[id="test.conditionalText"]');
      expect(conditionalTextField).to.exist;
    });


    it('should hide field if one of allMatch conditions is not met', async function() {

      // given
      const schema = [ {
        properties: {
          'test.checkbox': {
            type: 'boolean',
            label: 'Checkbox'
          },
          'test.radio': {
            type: 'radio',
            label: 'Radio',
            options: [
              { label: 'One', value: 'one' },
              { label: 'Two', value: 'two' }
            ]
          },
          'test.conditionalText': {
            type: 'text',
            label: 'Conditional Text Input',
            condition: {
              allMatch: [
                { property: 'checkbox', equals: true },
                { property: 'radio', oneOf: [ 'one' ] }
              ]
            }
          }
        }
      } ];

      const { getByLabelText, queryByLabelText } = createSettingsForm({
        schema,
        initialValues: {
          'test': {
            'checkbox': true,
            'radio': 'one'
          }
        }
      });

      // assume
      expect(getByLabelText('Checkbox').getAttribute('aria-checked')).to.equal('true');
      expect(queryByLabelText('Conditional Text Input')).to.exist;

      // when
      fireEvent.click(getByLabelText('Checkbox'));

      // then
      expect(queryByLabelText('Conditional Text Input')).to.not.exist;
    });

  });


  describe('validation constraints', function() {

    describe('notEmpty constraint', function() {

      it('should validate required field with boolean true (default message)', async function() {

        // given
        const schema = [
          {
            properties: {
              'test.requiredText': {
                type: 'text',
                label: 'Required Text',
                constraints: {
                  notEmpty: true
                }
              }
            }
          }
        ];

        const { container } = createSettingsForm({ schema, initialValues: { test: {} } });

        const field = container.querySelector('input[id="test.requiredText"]');
        fireEvent.change(field, { target: { value: '' } });
        fireEvent.blur(field);

        await waitFor(() => {
          const errorMessage = getErrorMessage(container);
          expect(errorMessage).to.exist;
          expect(errorMessage.textContent).to.equal('Required Text must not be empty');
        });

        // when
        fireEvent.change(field, { target: { value: 'some value' } });
        fireEvent.blur(field);

        // then
        await expectNoError(container);

      });


      it('should validate required field with custom error message', async function() {

        // given
        const schema = [
          {
            properties: {
              'test.requiredText': {
                type: 'text',
                label: 'Required Text',
                constraints: {
                  notEmpty: 'Please provide a value for this field'
                }
              }
            }
          }
        ];

        const { container } = createSettingsForm({ schema, initialValues: { test: {} } });

        // when
        const field = container.querySelector('input[id="test.requiredText"]');
        fireEvent.change(field, { target: { value: '' } });
        fireEvent.blur(field);

        // then
        await expectError(container, 'Please provide a value for this field');
      });

    });


    describe('pattern constraint', function() {

      it('should validate field with string pattern (default message)', async function() {

        // given
        const schema = [ {
          properties: {
            'test.emailField': {
              type: 'text',
              label: 'Email',
              constraints: {
                pattern: '^[\\w-\\.]+@([\\w-]+\\.)+[\\w-]{2,4}$'
              }
            }
          }
        } ];

        const { container } = createSettingsForm({ schema, initialValues: { test: {} } });

        // when
        const field = container.querySelector('input[id="test.emailField"]');
        fireEvent.change(field, { target: { value: 'invalid-email' } });
        fireEvent.blur(field);

        // then
        await expectError(container, 'Email must match pattern ^[\\w-\\.]+@([\\w-]+\\.)+[\\w-]{2,4}$');
      });


      it('should validate field with pattern object', async function() {

        // given
        const schema = [
          {
            properties: {
              'test.emailField': {
                type: 'text',
                label: 'Email',
                constraints: {
                  pattern: {
                    value: '^[\\w-\\.]+@([\\w-]+\\.)+[\\w-]{2,4}$',
                    message: 'Please enter a valid email address'
                  }
                }
              }
            }
          }
        ];

        const { container } = createSettingsForm({ schema, initialValues: { test: {} } });

        // when
        const field = container.querySelector('input[id="test.emailField"]');
        fireEvent.change(field, { target: { value: 'invalid-email' } });
        fireEvent.blur(field);

        // then
        await expectError(container, 'Please enter a valid email address');
      });


      it('should skip validation for undefined values', async function() {

        // given
        const schema = [
          {
            properties: {
              'test.select': {
                type: 'select',
                label: 'Select',
                options: [],
                constraints: {
                  pattern: {
                    value: 'second',
                    message: 'Please select the second option'
                  }
                }
              }
            }
          }
        ];

        // when
        const { container } = createSettingsForm({ schema, initialValues: { test: { select: undefined } } });

        // then
        await expectNoError(container);
      });


      it('should pass validation when pattern matches', async function() {

        // given
        const schema = [
          {
            properties: {
              'test.emailField': {
                type: 'text',
                label: 'Email',
                constraints: {
                  pattern: '^[\\w-\\.]+@([\\w-]+\\.)+[\\w-]{2,4}$'
                }
              }
            }
          }
        ];

        const { container } = createSettingsForm({ schema, initialValues: { test: {} } });

        // assert validation triggered
        const field = container.querySelector('input[id="test.emailField"]');
        fireEvent.change(field, { target: { value: 'invalid' } });
        fireEvent.blur(field);

        await waitFor(() => {
          const errorMessage = getErrorMessage(container);
          expect(errorMessage).to.exist;
        });

        // when
        fireEvent.change(field, { target: { value: 'user@example.com' } });
        fireEvent.blur(field);

        // then
        await expectNoError(container);
      });


      it('should persist a valid value', async function() {

        // given
        const onChange = sinon.spy();
        const schema = [
          {
            properties: {
              'test.emailField': {
                type: 'text',
                label: 'Email',
                constraints: {
                  pattern: '^[\\w-\\.]+@([\\w-]+\\.)+[\\w-]{2,4}$'
                }
              }
            }
          }
        ];

        const { container } = createSettingsForm({ schema, initialValues: { test: {} }, onChange });

        const field = container.querySelector('input[id="test.emailField"]');

        // when
        fireEvent.change(field, { target: { value: 'test@example.com' } });
        fireEvent.blur(field);

        // then
        await expectNoError(container);
        expect(onChange).to.have.been.calledWith(sinon.match({ 'test': { 'emailField': 'test@example.com' } }));
      });


      it('should persist an invalid value', async function() {

        // given
        const onChange = sinon.spy();
        const schema = [
          {
            properties: {
              'test.emailField': {
                type: 'text',
                label: 'Email',
                constraints: {
                  pattern: '^[\\w-\\.]+@([\\w-]+\\.)+[\\w-]{2,4}$'
                }
              }
            }
          }
        ];

        const { container } = createSettingsForm({ schema, initialValues: { test: {} }, onChange });

        const field = container.querySelector('input[id="test.emailField"]');

        // when
        fireEvent.change(field, { target: { value: 'invalid-email' } });
        fireEvent.blur(field);

        // then
        await expectError(container, 'Email must match pattern ^[\\w-\\.]+@([\\w-]+\\.)+[\\w-]{2,4}$');
        expect(onChange).to.have.been.calledWith(sinon.match({ 'test': { 'emailField': 'invalid-email' } }));
      });

    });


    describe('combined constraints', function() {

      it('should validate both notEmpty and pattern constraints', async function() {

        // given
        const schema = [
          {
            properties: {
              'test.urlField': {
                type: 'text',
                label: 'URL',
                constraints: {
                  notEmpty: true,
                  pattern: {
                    value: '^https?:\\/\\/.+',
                    message: 'URL must start with http:// or https://'
                  }
                }
              }
            }
          }
        ];

        const { container } = createSettingsForm({ schema, initialValues: { test: {} } });

        const field = container.querySelector('input[id="test.urlField"]');

        // when
        fireEvent.change(field, { target: { value: '' } });
        fireEvent.blur(field);

        // then
        await expectError(container, 'URL must not be empty');

        // when
        fireEvent.change(field, { target: { value: 'invalid-url' } });
        fireEvent.blur(field);

        // then
        await expectError(container, 'URL must start with http:// or https://');

        // when
        fireEvent.change(field, { target: { value: 'https://example.com' } });
        fireEvent.blur(field);

        // then
        await expectNoError(container);
      });

    });


    it('should show validation errors as soon as settings are opened', async function() {

      // given
      const schema = [
        {
          properties: {
            'test.requiredText': {
              type: 'text',
              label: 'Required Text',
              constraints: {
                notEmpty: true
              }
            }
          }
        }
      ];

      // when
      const { container } = createSettingsForm({ schema, initialValues: { test: {} } });

      // then
      await expectError(container, 'Required Text must not be empty');
    });


    it('should not validate fields without constraints', async function() {

      // given
      const schema = [ {
        properties: {
          'test.normalText': {
            type: 'text',
            label: 'Normal Text'
          }
        }
      } ];

      const { container } = createSettingsForm({ schema });

      // when
      const field = container.querySelector('input[id="test.normalText"]');
      fireEvent.change(field, { target: { value: '' } });
      fireEvent.blur(field);

      // then - give a small amount of time for any potential validation to occur
      // but since there are no constraints, no error should appear
      await new Promise(resolve => setTimeout(resolve, 10));

      await expectNoError(container);
    });

  });


  describe('validateProperties', function() {

    it('should return error for null values', function() {

      // given
      const properties = [];

      // when
      const errors = validateProperties(null, properties);

      // then
      expect(errors).to.have.property('_error');
    });


    it('should return error for undefined values', function() {

      // given
      const properties = [];

      // when
      const errors = validateProperties(undefined, properties);

      // then
      expect(errors).to.have.property('_error');
    });


    it('should return empty errors for valid values', function() {

      // given
      const properties = [
        { key: 'name', constraints: { notEmpty: true } }
      ];

      // when
      const errors = validateProperties({ name: 'test' }, properties);

      // then
      expect(errors).to.deep.equal({});
    });


    it('should return error for empty required field', function() {

      // given
      const properties = [
        { key: 'name', label: 'Name', constraints: { notEmpty: true } }
      ];

      // when
      const errors = validateProperties({ name: '' }, properties);

      // then
      expect(errors).to.have.property('name');
    });


    it('should return custom error message for notEmpty', function() {

      // given
      const properties = [
        { key: 'name', constraints: { notEmpty: 'Name is required!' } }
      ];

      // when
      const errors = validateProperties({ name: '' }, properties);

      // then
      expect(errors.name).to.equal('Name is required!');
    });


    it('should return error for invalid pattern', function() {

      // given
      const properties = [
        { key: 'email', constraints: { pattern: { value: '^[^@]+@[^@]+$', message: 'Invalid email' } } }
      ];

      // when
      const errors = validateProperties({ email: 'invalid' }, properties);

      // then
      expect(errors.email).to.equal('Invalid email');
    });


    it('should skip validation if condition is not met', function() {

      // given
      const properties = [
        { key: 'type', constraints: {} },
        { key: 'secret', constraints: { notEmpty: true }, condition: { property: 'type', equals: 'oauth' } }
      ];

      // when
      const errors = validateProperties({ type: 'none', secret: '' }, properties);

      // then
      expect(errors).to.deep.equal({});
    });


    it('should validate if condition is met', function() {

      // given
      const properties = [
        { key: 'type', constraints: {} },
        { key: 'secret', constraints: { notEmpty: true }, condition: { property: 'type', equals: 'oauth' } }
      ];

      // when
      const errors = validateProperties({ type: 'oauth', secret: '' }, properties);

      // then
      expect(errors).to.have.property('secret');
    });


    it('should support oneOf condition', function() {

      // given
      const properties = [
        { key: 'type', constraints: {} },
        { key: 'token', constraints: { notEmpty: true }, condition: { property: 'type', oneOf: [ 'oauth', 'basic' ] } }
      ];

      // when
      const errors = validateProperties({ type: 'oauth', token: '' }, properties);

      // then
      expect(errors).to.have.property('token');
    });


    it('should support allMatch condition', function() {

      // given
      const properties = [
        { key: 'enabled', constraints: {} },
        { key: 'type', constraints: {} },
        {
          key: 'secret',
          constraints: { notEmpty: true },
          condition: {
            allMatch: [
              { property: 'enabled', equals: true },
              { property: 'type', equals: 'oauth' }
            ]
          }
        }
      ];

      // when
      const errors = validateProperties({ enabled: true, type: 'oauth', secret: '' }, properties);

      // then
      expect(errors).to.have.property('secret');
    });


    it('should not validate when allMatch condition is not fully met', function() {

      // given
      const properties = [
        { key: 'enabled', constraints: {} },
        { key: 'type', constraints: {} },
        {
          key: 'secret',
          constraints: { notEmpty: true },
          condition: {
            allMatch: [
              { property: 'enabled', equals: true },
              { property: 'type', equals: 'oauth' }
            ]
          }
        }
      ];

      // when
      const errors = validateProperties({ enabled: false, type: 'oauth', secret: '' }, properties);

      // then
      expect(errors).to.deep.equal({});
    });

  });

});

// helpers

function createSettingsForm({ schema, initialValues, onChange = () => {} } = {}) {

  return render(
    <Formik
      initialValues={ initialValues }
      enableReinitialize
    >
      <SettingsForm
        schema={ schema }
        onChange={ onChange }
      />
    </Formik>
  );
}

async function expectNoError(container) {
  await waitFor(() => {
    const errorMessage = getErrorMessage(container);
    expect(errorMessage).to.not.exist;
  });
}

async function expectError(container, message) {
  await waitFor(() => {
    const errorMessage = getErrorMessage(container);
    expect(errorMessage).to.exist;

    message && expect(errorMessage.textContent).to.equal(message);
  });
}

function getErrorMessage(container) {
  const field = container.querySelector('[aria-invalid="true"]');

  return field && document.getElementById(field.getAttribute('aria-errormessage'));
}

async function selectOption(trigger, label) {
  await userEvent.click(trigger);
  await userEvent.click(screen.getByRole('option', { name: label }));
}
