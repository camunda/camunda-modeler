/******/ (() => { // webpackBootstrap
/******/ 	var __webpack_modules__ = ({

/***/ "./client/TestClient.js"
/*!******************************!*\
  !*** ./client/TestClient.js ***!
  \******************************/
(__unused_webpack_module, __webpack_exports__, __webpack_require__) {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (/* binding */ TestClient)
/* harmony export */ });
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! react */ "../../../node_modules/camunda-modeler-plugin-helpers/vendor/react.js");
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_0___default = /*#__PURE__*/__webpack_require__.n(react__WEBPACK_IMPORTED_MODULE_0__);
/* harmony import */ var camunda_modeler_plugin_helpers_components_Fill__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(/*! camunda-modeler-plugin-helpers/components/Fill */ "../../../node_modules/camunda-modeler-plugin-helpers/components/Fill.js");
/* harmony import */ var _TestModal__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(/*! ./TestModal */ "./client/TestModal.js");
/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */




const PLUGIN_NAME = 'test-client';
const PLUGIN_SETTINGS = {
  id: 'testClientPlugin',
  title: 'Test Client Plugin',
  properties: {
    'testClientPlugin.heartbeat': {
      type: 'boolean',
      default: true,
      label: 'Will My Heart Go On?',
      description: 'Enable the heart icon in the status bar.'
    },
    'testClientPlugin.iconColor': {
      type: 'text',
      default: '#10ad73',
      label: 'Icon color',
      description: 'Color of the lovely heart icon.'
    },
    'testClientPlugin.showAllFields': {
      type: 'boolean',
      default: false,
      label: 'Show all possible form fields'
    },
    'testClientPlugin.textInput': {
      type: 'text',
      label: 'Constrained Text Input with Hint',
      description: 'describing the text input',
      hint: 'Hint (must be URL)',
      // showcasing that also absolute path works
      condition: {
        property: 'testClientPlugin.showAllFields',
        equals: true
      },
      constraints: {
        notEmpty: 'This field must be filled',
        pattern: {
          value: /(https?:\/\/).*/,
          message: 'Must be a valid URL'
        }
      }
    },
    'testClientPlugin.passwordInput': {
      type: 'password',
      label: 'Password Input',
      description: 'describing the password',
      condition: {
        property: 'showAllFields',
        equals: true
      },
      constraints: {
        pattern: {
          value: 'secret',
          message: 'Password must be secret'
        }
      }
    },
    'testClientPlugin.number': {
      type: 'number',
      default: 5,
      label: 'Number Input',
      description: 'describing the number input',
      condition: {
        property: 'showAllFields',
        equals: true
      }
    },
    'testClientPlugin.boolean': {
      type: 'boolean',
      default: false,
      label: 'Checkbox',
      description: 'describing the checkbox',
      documentationUrl: 'https://docs.camunda.io/docs/apis-tools/camunda-8-api/overview/',
      condition: {
        property: 'showAllFields',
        equals: true
      },
      constraints: {
        pattern: {
          value: false,
          message: 'You must uncheck the box'
        }
      }
    },
    'testClientPlugin.select': {
      type: 'select',
      label: 'Select Dropdown',
      placeholder: 'You need to select second',
      description: 'describing the select',
      documentationUrl: 'https://docs.camunda.io/docs/apis-tools/camunda-8-api/overview/',
      options: [{
        label: 'First Option',
        value: 'first'
      }, {
        label: 'Second Option',
        value: 'second'
      }, {
        label: 'Third Option',
        value: 'third'
      }],
      condition: {
        property: 'showAllFields',
        equals: true
      },
      constraints: {
        pattern: 'second'
      }
    },
    'testClientPlugin.radio': {
      type: 'radio',
      label: 'Radio for oneOf & matchAll condition',
      description: 'describing the radio',
      documentationUrl: 'https://docs.camunda.io/docs/apis-tools/camunda-8-api/overview/',
      options: [{
        label: 'First Option (show)',
        value: 'first'
      }, {
        label: 'Second Option (hide)',
        value: 'second'
      }, {
        label: 'Third Option (show)',
        value: 'third'
      }],
      condition: {
        property: 'showAllFields',
        equals: true
      },
      constraints: {
        pattern: 'second'
      }
    },
    'testClientPlugin.conditionOneOfTextField': {
      type: 'text',
      label: 'allMatch(equals, oneOf) Text Field',
      condition: {
        allMatch: [{
          property: 'showAllFields',
          equals: true
        }, {
          property: 'radio',
          oneOf: ['first', 'third']
        }]
      }
    }
  }
};
function TestClient(props) {
  const {
    subscribe,
    config,
    settings
  } = props;
  const [saveCounter, setSaveCounter] = (0,react__WEBPACK_IMPORTED_MODULE_0__.useState)(0);
  const [tabType, setTabType] = (0,react__WEBPACK_IMPORTED_MODULE_0__.useState)(null);
  const [showModal, setShowModal] = (0,react__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const [color, setColor] = (0,react__WEBPACK_IMPORTED_MODULE_0__.useState)('#10ad73');
  const [heartbeat, setHeartbeat] = (0,react__WEBPACK_IMPORTED_MODULE_0__.useState)(true);
  (0,react__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
    settings.register(PLUGIN_SETTINGS);
    const initialValues = settings.get();
    setColor(initialValues['testClientPlugin.iconColor']);
    setHeartbeat(initialValues['testClientPlugin.heartbeat']);
  }, []);
  (0,react__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
    const unsubColor = settings.subscribe('testClientPlugin.iconColor', ({
      value
    }) => {
      setColor(value);
    });
    const unsubHeartbeat = settings.subscribe('testClientPlugin.heartbeat', ({
      value
    }) => {
      setHeartbeat(value);
    });
    return () => {
      unsubColor();
      unsubHeartbeat();
    };
  }, []);
  (0,react__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
    subscribe('tab.saved', event => {
      console.log('[TestClient]', 'Tab saved', event.tab);
      setSaveCounter(prev => prev + 1);
    });
    subscribe('app.activeTabChanged', ({
      activeTab
    }) => {
      setTabType(activeTab.type);
    });
  }, []);
  (0,react__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
    config.getForPlugin(PLUGIN_NAME, 'saveCounter', 0).then(value => {
      console.log('[TestClient]', 'last session save counter:', value);
    });

    // cleanup for next session
    config.setForPlugin(PLUGIN_NAME, 'saveCounter', 0);
  }, []);
  (0,react__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
    config.setForPlugin(PLUGIN_NAME, 'saveCounter', saveCounter);
  }, [saveCounter]);
  return /*#__PURE__*/react__WEBPACK_IMPORTED_MODULE_0___default().createElement(react__WEBPACK_IMPORTED_MODULE_0__.Fragment, null, /*#__PURE__*/react__WEBPACK_IMPORTED_MODULE_0___default().createElement(camunda_modeler_plugin_helpers_components_Fill__WEBPACK_IMPORTED_MODULE_1__["default"], {
    slot: "toolbar"
  }, "Saved: ", saveCounter), heartbeat && /*#__PURE__*/react__WEBPACK_IMPORTED_MODULE_0___default().createElement(camunda_modeler_plugin_helpers_components_Fill__WEBPACK_IMPORTED_MODULE_1__["default"], {
    slot: "status-bar__file"
  }, /*#__PURE__*/react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", {
    type: "button",
    onClick: () => setShowModal(true),
    className: "btn",
    title: "Just an icon (test-client plug-in contributed)",
    style: {
      color: '#10ad73'
    }
  }, /*#__PURE__*/react__WEBPACK_IMPORTED_MODULE_0___default().createElement(TestIcon, {
    color: color
  }))), /*#__PURE__*/react__WEBPACK_IMPORTED_MODULE_0___default().createElement(camunda_modeler_plugin_helpers_components_Fill__WEBPACK_IMPORTED_MODULE_1__["default"], {
    slot: "status-bar__app",
    group: "0_first"
  }, /*#__PURE__*/react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", {
    className: "btn",
    style: {
      background: '#10ad73',
      color: '#FEFEFE'
    }
  }, "Saved: ", saveCounter)), tabType === 'cloud-bpmn' && /*#__PURE__*/react__WEBPACK_IMPORTED_MODULE_0___default().createElement(camunda_modeler_plugin_helpers_components_Fill__WEBPACK_IMPORTED_MODULE_1__["default"], {
    slot: "bottom-panel",
    label: "Cloud Plugin",
    id: "cloudPlugin"
  }, /*#__PURE__*/react__WEBPACK_IMPORTED_MODULE_0___default().createElement("h1", null, "Hello World")), showModal && /*#__PURE__*/react__WEBPACK_IMPORTED_MODULE_0___default().createElement(_TestModal__WEBPACK_IMPORTED_MODULE_2__["default"], {
    onClose: () => setShowModal(false)
  }));
}
function TestIcon({
  color
}) {
  return /*#__PURE__*/react__WEBPACK_IMPORTED_MODULE_0___default().createElement("svg", {
    xmlns: "http://www.w3.org/2000/svg",
    viewBox: "0 0 16 16",
    width: "16",
    height: "16"
  }, /*#__PURE__*/react__WEBPACK_IMPORTED_MODULE_0___default().createElement("path", {
    fill: color,
    fillRule: "evenodd",
    d: "M7.655 14.916L8 14.25l.345.666a.752.752 0 01-.69 0zm0 0L8 14.25l.345.666.002-.001.006-.003.018-.01a7.643 7.643 0 00.31-.17 22.08 22.08 0 003.433-2.414C13.956 10.731 16 8.35 16 5.5 16 2.836 13.914 1 11.75 1 10.203 1 8.847 1.802 8 3.02 7.153 1.802 5.797 1 4.25 1 2.086 1 0 2.836 0 5.5c0 2.85 2.045 5.231 3.885 6.818a22.075 22.075 0 003.744 2.584l.018.01.006.003h.002z"
  }));
}

/***/ },

/***/ "./client/TestModal.js"
/*!*****************************!*\
  !*** ./client/TestModal.js ***!
  \*****************************/
(__unused_webpack_module, __webpack_exports__, __webpack_require__) {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (/* binding */ TestModal)
/* harmony export */ });
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! react */ "../../../node_modules/camunda-modeler-plugin-helpers/vendor/react.js");
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_0___default = /*#__PURE__*/__webpack_require__.n(react__WEBPACK_IMPORTED_MODULE_0__);
/* harmony import */ var camunda_modeler_plugin_helpers_components_Modal__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(/*! camunda-modeler-plugin-helpers/components/Modal */ "../../../node_modules/camunda-modeler-plugin-helpers/components/Modal.js");
/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */



function TestModal({
  onClose
}) {
  return /*#__PURE__*/react__WEBPACK_IMPORTED_MODULE_0___default().createElement(camunda_modeler_plugin_helpers_components_Modal__WEBPACK_IMPORTED_MODULE_1__["default"], {
    onClose: onClose
  }, /*#__PURE__*/react__WEBPACK_IMPORTED_MODULE_0___default().createElement(camunda_modeler_plugin_helpers_components_Modal__WEBPACK_IMPORTED_MODULE_1__["default"].Title, null, "Test plug-in modal"), /*#__PURE__*/react__WEBPACK_IMPORTED_MODULE_0___default().createElement(camunda_modeler_plugin_helpers_components_Modal__WEBPACK_IMPORTED_MODULE_1__["default"].Body, null, /*#__PURE__*/react__WEBPACK_IMPORTED_MODULE_0___default().createElement("p", {
    style: {
      color: 'var(--neutral-foreground-subtle)'
    }
  }, "Contributed by the test-client plug-in.")));
}

/***/ },

/***/ "../../../node_modules/camunda-modeler-plugin-helpers/components/Fill.js"
/*!*******************************************************************************!*\
  !*** ../../../node_modules/camunda-modeler-plugin-helpers/components/Fill.js ***!
  \*******************************************************************************/
(__unused_webpack_module, __webpack_exports__, __webpack_require__) {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
/* harmony import */ var _helper_js__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! ../helper.js */ "../../../node_modules/camunda-modeler-plugin-helpers/helper.js");


/**
 * Fill component. Set `slot` to "toolbar" to include in the top toolbar.
 * Use `group` and `priority=0` to place for correct ordering. The higher
 * the priority, the earlier the Fill is displayed within the group.
 *
 * @type {import('react').ComponentType<{ slot: string, group?: string, priority?: Number }>}
 *
 * @example
 *
 * import Fill from 'camunda-modeler-plugin-helpers/components/Fill.js';
 *
 * function CustomFill(props) {
 *   return (
 *     <Fill group="4_export" slot="toolbar" priority={100}>
 *       <button type="button" onClick={ props.openExportTool }>
 *         Open Export Tool
 *       </button>
 *     </Fill>
 *   );
 * }
 */
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ((0,_helper_js__WEBPACK_IMPORTED_MODULE_0__.returnOrThrow)(() => window.components?.Fill, '5.0'));

/***/ },

/***/ "../../../node_modules/camunda-modeler-plugin-helpers/components/Modal.js"
/*!********************************************************************************!*\
  !*** ../../../node_modules/camunda-modeler-plugin-helpers/components/Modal.js ***!
  \********************************************************************************/
(__unused_webpack_module, __webpack_exports__, __webpack_require__) {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
/* harmony import */ var _helper_js__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! ../helper.js */ "../../../node_modules/camunda-modeler-plugin-helpers/helper.js");


/**
 * Modal component.
 *
 * @type {import('react').ComponentType<{ onClose: Function }>}
 *
 * @example
 *
 * import Modal from 'camunda-modeler-plugin-helpers/components/Modal.js';
 *
 * function CustomModal(props) {
 *   return (
 *    <Modal onClose={ props.onClose }>
 *      <Modal.Title>
 *        Custom Modal
 *      </Modal.Title>
 *      <Modal.Body>
 *        Hello world!
 *      </Modal.Body>
 *      <Modal.Footer>
 *        <button type="button" onClick={ props.onClose }>
 *          Close
 *        </button>
 *      </Modal.Footer>
 *    </Modal>
 *   );
 * }
 */
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ((0,_helper_js__WEBPACK_IMPORTED_MODULE_0__.returnOrThrow)(() => window.components?.Modal, '5.0'));

/***/ },

/***/ "../../../node_modules/camunda-modeler-plugin-helpers/helper.js"
/*!**********************************************************************!*\
  !*** ../../../node_modules/camunda-modeler-plugin-helpers/helper.js ***!
  \**********************************************************************/
(module) {

function returnOrThrow(getter, minimalModelerVersion) {
  let result;
  try {
    result = getter();
  } catch {

    // the Modeler does not provide the export
  }

  if (!result) {
    throw new Error(`Not compatible with Camunda Modeler < ${minimalModelerVersion}`);
  }

  return result;
}

module.exports = {
  returnOrThrow
};


/***/ },

/***/ "../../../node_modules/camunda-modeler-plugin-helpers/index.js"
/*!*********************************************************************!*\
  !*** ../../../node_modules/camunda-modeler-plugin-helpers/index.js ***!
  \*********************************************************************/
(__unused_webpack_module, __webpack_exports__, __webpack_require__) {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   getModelerDirectory: () => (/* binding */ getModelerDirectory),
/* harmony export */   getPluginsDirectory: () => (/* binding */ getPluginsDirectory),
/* harmony export */   registerBpmnJSModdleExtension: () => (/* binding */ registerBpmnJSModdleExtension),
/* harmony export */   registerBpmnJSPlugin: () => (/* binding */ registerBpmnJSPlugin),
/* harmony export */   registerClientExtension: () => (/* binding */ registerClientExtension),
/* harmony export */   registerClientPlugin: () => (/* binding */ registerClientPlugin),
/* harmony export */   registerCloudBpmnJSModdleExtension: () => (/* binding */ registerCloudBpmnJSModdleExtension),
/* harmony export */   registerCloudBpmnJSPlugin: () => (/* binding */ registerCloudBpmnJSPlugin),
/* harmony export */   registerCloudDmnJSModdleExtension: () => (/* binding */ registerCloudDmnJSModdleExtension),
/* harmony export */   registerCloudDmnJSPlugin: () => (/* binding */ registerCloudDmnJSPlugin),
/* harmony export */   registerCloudFormJSPlugin: () => (/* binding */ registerCloudFormJSPlugin),
/* harmony export */   registerDmnJSModdleExtension: () => (/* binding */ registerDmnJSModdleExtension),
/* harmony export */   registerDmnJSPlugin: () => (/* binding */ registerDmnJSPlugin),
/* harmony export */   registerFormJSPlugin: () => (/* binding */ registerFormJSPlugin),
/* harmony export */   registerPlatformBpmnJSModdleExtension: () => (/* binding */ registerPlatformBpmnJSModdleExtension),
/* harmony export */   registerPlatformBpmnJSPlugin: () => (/* binding */ registerPlatformBpmnJSPlugin),
/* harmony export */   registerPlatformDmnJSModdleExtension: () => (/* binding */ registerPlatformDmnJSModdleExtension),
/* harmony export */   registerPlatformDmnJSPlugin: () => (/* binding */ registerPlatformDmnJSPlugin),
/* harmony export */   registerPlatformFormJSPlugin: () => (/* binding */ registerPlatformFormJSPlugin)
/* harmony export */ });
/**
 * Validate and register a client plugin.
 *
 * @param {Object} plugin
 * @param {String} type
 */
function registerClientPlugin(plugin, type) {
  var plugins = window.plugins || [];
  window.plugins = plugins;

  if (!plugin) {
    throw new Error('plugin not specified');
  }

  if (!type) {
    throw new Error('type not specified');
  }

  plugins.push({
    plugin: plugin,
    type: type
  });
}

/**
 * Validate and register a client plugin.
 *
 * @param {import('react').ComponentType} extension
 *
 * @example
 *
 * import MyExtensionComponent from './MyExtensionComponent';
 *
 * registerClientExtension(MyExtensionComponent);
 */
function registerClientExtension(component) {
  registerClientPlugin(component, 'client');
}

/**
 * Validate and register a bpmn-js plugin.
 *
 * @param {Object} module
 *
 * @example
 *
 * import {
 *   registerBpmnJSPlugin
 * } from 'camunda-modeler-plugin-helpers';
 *
 * const BpmnJSModule = {
 *   __init__: [ 'myService' ],
 *   myService: [ 'type', ... ]
 * };
 *
 * registerBpmnJSPlugin(BpmnJSModule);
 */
function registerBpmnJSPlugin(module) {
  registerClientPlugin(module, 'bpmn.modeler.additionalModules');
}

/**
 * Validate and register a platform specific bpmn-js plugin.
 *
 * @param {Object} module
 *
 * @example
 *
 * import {
 *   registerPlatformBpmnJSPlugin
 * } from 'camunda-modeler-plugin-helpers';
 *
 * const BpmnJSModule = {
 *   __init__: [ 'myService' ],
 *   myService: [ 'type', ... ]
 * };
 *
 * registerPlatformBpmnJSPlugin(BpmnJSModule);
 */
function registerPlatformBpmnJSPlugin(module) {
  registerClientPlugin(module, 'bpmn.platform.modeler.additionalModules');
}

/**
 * Validate and register a cloud specific bpmn-js plugin.
 *
 * @param {Object} module
 *
 * @example
 *
 * import {
 *   registerCloudBpmnJSPlugin
 * } from 'camunda-modeler-plugin-helpers';
 *
 * const BpmnJSModule = {
 *   __init__: [ 'myService' ],
 *   myService: [ 'type', ... ]
 * };
 *
 * registerCloudBpmnJSPlugin(BpmnJSModule);
 */
function registerCloudBpmnJSPlugin(module) {
  registerClientPlugin(module, 'bpmn.cloud.modeler.additionalModules');
}

/**
 * Validate and register a bpmn-moddle extension plugin.
 *
 * @param {Object} descriptor
 *
 * @example
 * import {
 *   registerBpmnJSModdleExtension
 * } from 'camunda-modeler-plugin-helpers';
 *
 * var moddleDescriptor = {
 *   name: 'my descriptor',
 *   uri: 'http://example.my.company.localhost/schema/my-descriptor/1.0',
 *   prefix: 'mydesc',
 *
 *   ...
 * };
 *
 * registerBpmnJSModdleExtension(moddleDescriptor);
 */
function registerBpmnJSModdleExtension(descriptor) {
  registerClientPlugin(descriptor, 'bpmn.modeler.moddleExtension');
}

/**
 * Validate and register a platform specific bpmn-moddle extension plugin.
 *
 * @param {Object} descriptor
 *
 * @example
 * import {
 *   registerPlatformBpmnJSModdleExtension
 * } from 'camunda-modeler-plugin-helpers';
 *
 * var moddleDescriptor = {
 *   name: 'my descriptor',
 *   uri: 'http://example.my.company.localhost/schema/my-descriptor/1.0',
 *   prefix: 'mydesc',
 *
 *   ...
 * };
 *
 * registerPlatformBpmnJSModdleExtension(moddleDescriptor);
 */
function registerPlatformBpmnJSModdleExtension(descriptor) {
  registerClientPlugin(descriptor, 'bpmn.platform.modeler.moddleExtension');
}

/**
 * Validate and register a cloud specific bpmn-moddle extension plugin.
 *
 * @param {Object} descriptor
 *
 * @example
 * import {
 *   registerCloudBpmnJSModdleExtension
 * } from 'camunda-modeler-plugin-helpers';
 *
 * var moddleDescriptor = {
 *   name: 'my descriptor',
 *   uri: 'http://example.my.company.localhost/schema/my-descriptor/1.0',
 *   prefix: 'mydesc',
 *
 *   ...
 * };
 *
 * registerCloudBpmnJSModdleExtension(moddleDescriptor);
 */
function registerCloudBpmnJSModdleExtension(descriptor) {
  registerClientPlugin(descriptor, 'bpmn.cloud.modeler.moddleExtension');
}

/**
 * Validate and register a dmn-moddle extension plugin.
 *
 * @param {Object} descriptor
 *
 * @example
 * import {
 *   registerDmnJSModdleExtension
 * } from 'camunda-modeler-plugin-helpers';
 *
 * var moddleDescriptor = {
 *   name: 'my descriptor',
 *   uri: 'http://example.my.company.localhost/schema/my-descriptor/1.0',
 *   prefix: 'mydesc',
 *
 *   ...
 * };
 *
 * registerDmnJSModdleExtension(moddleDescriptor);
 */
function registerDmnJSModdleExtension(descriptor) {
  registerClientPlugin(descriptor, 'dmn.modeler.moddleExtension');
}

/**
 * Validate and register a cloud specific dmn-moddle extension plugin.
 *
 * @param {Object} descriptor
 *
 * @example
 * import {
 *   registerCloudDmnJSModdleExtension
 * } from 'camunda-modeler-plugin-helpers';
 *
 * var moddleDescriptor = {
 *   name: 'my descriptor',
 *   uri: 'http://example.my.company.localhost/schema/my-descriptor/1.0',
 *   prefix: 'mydesc',
 *
 *   ...
 * };
 *
 * registerCloudDmnJSModdleExtension(moddleDescriptor);
 */
function registerCloudDmnJSModdleExtension(descriptor) {
  registerClientPlugin(descriptor, 'dmn.cloud.modeler.moddleExtension');
}

/**
 * Validate and register a platform specific dmn-moddle extension plugin.
 *
 * @param {Object} descriptor
 *
 * @example
 * import {
 *   registerPlatformDmnJSModdleExtension
 * } from 'camunda-modeler-plugin-helpers';
 *
 * var moddleDescriptor = {
 *   name: 'my descriptor',
 *   uri: 'http://example.my.company.localhost/schema/my-descriptor/1.0',
 *   prefix: 'mydesc',
 *
 *   ...
 * };
 *
 * registerPlatformDmnJSModdleExtension(moddleDescriptor);
 */
function registerPlatformDmnJSModdleExtension(descriptor) {
  registerClientPlugin(descriptor, 'dmn.platform.modeler.moddleExtension');
}

/**
 * Validate and register a dmn-js plugin.
 *
 * @param {Object} module
 *
 * @example
 *
 * import {
 *   registerDmnJSPlugin
 * } from 'camunda-modeler-plugin-helpers';
 *
 * const DmnJSModule = {
 *   __init__: [ 'myService' ],
 *   myService: [ 'type', ... ]
 * };
 *
 * registerDmnJSPlugin(DmnJSModule, [ 'drd', 'literalExpression' ]);
 * registerDmnJSPlugin(DmnJSModule, 'drd')
 */
function registerDmnJSPlugin(module, components) {

  if (!Array.isArray(components)) {
    components = [ components ];
  }

  components.forEach(c => registerClientPlugin(module, `dmn.modeler.${c}.additionalModules`));
}

/**
 * Validate and register a cloud specific dmn-js plugin.
 *
 * @param {Object} module
 *
 * @example
 *
 * import {
 *   registerCloudDmnJSPlugin
 * } from 'camunda-modeler-plugin-helpers';
 *
 * const DmnJSModule = {
 *   __init__: [ 'myService' ],
 *   myService: [ 'type', ... ]
 * };
 *
 * registerCloudDmnJSPlugin(DmnJSModule, [ 'drd', 'literalExpression' ]);
 * registerCloudDmnJSPlugin(DmnJSModule, 'drd')
 */
function registerCloudDmnJSPlugin(module, components) {

  if (!Array.isArray(components)) {
    components = [ components ];
  }

  components.forEach(c => registerClientPlugin(module, `dmn.cloud.modeler.${c}.additionalModules`));
}

/**
 * Validate and register a platform specific dmn-js plugin.
 *
 * @param {Object} module
 *
 * @example
 *
 * import {
 *   registerPlatformDmnJSPlugin
 * } from 'camunda-modeler-plugin-helpers';
 *
 * const DmnJSModule = {
 *   __init__: [ 'myService' ],
 *   myService: [ 'type', ... ]
 * };
 *
 * registerPlatformDmnJSPlugin(DmnJSModule, [ 'drd', 'literalExpression' ]);
 * registerPlatformDmnJSPlugin(DmnJSModule, 'drd')
 */
function registerPlatformDmnJSPlugin(module, components) {

  if (!Array.isArray(components)) {
    components = [ components ];
  }

  components.forEach(c => registerClientPlugin(module, `dmn.platform.modeler.${c}.additionalModules`));
}

/**
 * Validate and register a form-js plugin.
 *
 * The module is passed as additional module to the form editor and / or
 * the form preview (viewer). A custom form field must be registered with both.
 *
 * @param {Object} module
 * @param {'editor'|'viewer'|Array<'editor'|'viewer'>} [components=[ 'editor', 'viewer' ]]
 *
 * @example
 *
 * import {
 *   registerFormJSPlugin
 * } from 'camunda-modeler-plugin-helpers';
 *
 * const FormJSModule = {
 *   __init__: [ 'myService' ],
 *   myService: [ 'type', ... ]
 * };
 *
 * registerFormJSPlugin(FormJSModule);
 * registerFormJSPlugin(FormJSModule, [ 'editor', 'viewer' ]);
 * registerFormJSPlugin(FormJSModule, 'editor');
 */
function registerFormJSPlugin(module, components) {
  registerFormComponents(module, components, 'form.modeler');
}

/**
 * Validate and register a Camunda 8 specific form-js plugin.
 *
 * @param {Object} module
 * @param {'editor'|'viewer'|Array<'editor'|'viewer'>} [components=[ 'editor', 'viewer' ]]
 *
 * @example
 *
 * import {
 *   registerCloudFormJSPlugin
 * } from 'camunda-modeler-plugin-helpers';
 *
 * registerCloudFormJSPlugin(FormJSModule);
 * registerCloudFormJSPlugin(FormJSModule, 'editor');
 */
function registerCloudFormJSPlugin(module, components) {
  registerFormComponents(module, components, 'form.cloud.modeler');
}

/**
 * Validate and register a Camunda 7 specific form-js plugin.
 *
 * @param {Object} module
 * @param {'editor'|'viewer'|Array<'editor'|'viewer'>} [components=[ 'editor', 'viewer' ]]
 *
 * @example
 *
 * import {
 *   registerPlatformFormJSPlugin
 * } from 'camunda-modeler-plugin-helpers';
 *
 * registerPlatformFormJSPlugin(FormJSModule);
 * registerPlatformFormJSPlugin(FormJSModule, 'editor');
 */
function registerPlatformFormJSPlugin(module, components) {
  registerFormComponents(module, components, 'form.platform.modeler');
}

function registerFormComponents(module, components = [ 'editor', 'viewer' ], prefix) {

  if (!Array.isArray(components)) {
    components = [ components ];
  }

  components.forEach(c => {
    if (c !== 'editor' && c !== 'viewer') {
      throw new Error(`unknown form component <${ c }>, expected <editor> or <viewer>`);
    }

    registerClientPlugin(module, `${ prefix }.${ c }.additionalModules`);
  });
}

/**
 * Return the modeler directory, as a string.
 *
 * @deprecated Will be removed in future Camunda Modeler versions without replacement.
 *
 * @return {String}
 */
function getModelerDirectory() {
  return window.getModelerDirectory();
}

/**
 * Return the modeler plugin directory, as a string.
 *
 * @deprecated Will be removed in future Camunda Modeler versions without replacement.
 *
 * @return {String}
 */
function getPluginsDirectory() {
  return window.getPluginsDirectory();
}

/***/ },

/***/ "../../../node_modules/camunda-modeler-plugin-helpers/vendor/react.js"
/*!****************************************************************************!*\
  !*** ../../../node_modules/camunda-modeler-plugin-helpers/vendor/react.js ***!
  \****************************************************************************/
(module, __unused_webpack_exports, __webpack_require__) {

const { returnOrThrow } = __webpack_require__(/*! ../helper.js */ "../../../node_modules/camunda-modeler-plugin-helpers/helper.js");

/**
 * React object used by Camunda Modeler. Use it to create UI extension.
 *
 * @type {import('react')}
 */
module.exports = returnOrThrow(() => window.react, '3.4');


/***/ }

/******/ 	});
/************************************************************************/
/******/ 	// The module cache
/******/ 	const __webpack_module_cache__ = {};
/******/ 	
/******/ 	// The require function
/******/ 	function __webpack_require__(moduleId) {
/******/ 		// Check if module is in cache
/******/ 		const cachedModule = __webpack_module_cache__[moduleId];
/******/ 		if (cachedModule !== undefined) {
/******/ 			return cachedModule.exports;
/******/ 		}
/******/ 		// Create a new module (and put it into the cache)
/******/ 		const module = __webpack_module_cache__[moduleId] = {
/******/ 			// no module.id needed
/******/ 			// no module.loaded needed
/******/ 			exports: {}
/******/ 		};
/******/ 	
/******/ 		// Execute the module function
/******/ 		if (!(moduleId in __webpack_modules__)) {
/******/ 			delete __webpack_module_cache__[moduleId];
/******/ 			const e = new Error("Cannot find module '" + moduleId + "'");
/******/ 			e.code = 'MODULE_NOT_FOUND';
/******/ 			throw e;
/******/ 		}
/******/ 		__webpack_modules__[moduleId](module, module.exports, __webpack_require__);
/******/ 	
/******/ 		// Return the exports of the module
/******/ 		return module.exports;
/******/ 	}
/******/ 	
/************************************************************************/
/******/ 	/* webpack/runtime/compat get default export */
/******/ 	// getDefaultExport function for compatibility with non-harmony modules
/******/ 	__webpack_require__.n = (module) => {
/******/ 		const getter = module && module.__esModule ?
/******/ 			() => (module['default']) :
/******/ 			() => (module);
/******/ 		__webpack_require__.d(getter, { a: getter });
/******/ 		return getter;
/******/ 	};
/******/ 	
/******/ 	/* webpack/runtime/define property getters */
/******/ 	// define getter/value functions for harmony exports
/******/ 	__webpack_require__.d = (exports, definition) => {
/******/ 		for(var key in definition) {
/******/ 			if(__webpack_require__.o(definition, key) && !__webpack_require__.o(exports, key)) {
/******/ 				Object.defineProperty(exports, key, { enumerable: true, get: definition[key] });
/******/ 			}
/******/ 		}
/******/ 	};
/******/ 	
/******/ 	/* webpack/runtime/hasOwnProperty shorthand */
/******/ 	__webpack_require__.o = (obj, prop) => (Object.prototype.hasOwnProperty.call(obj, prop));
/******/ 	
/******/ 	/* webpack/runtime/make namespace object */
/******/ 	// define __esModule on exports
/******/ 	__webpack_require__.r = (exports) => {
/******/ 		Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });
/******/ 		Object.defineProperty(exports, '__esModule', { value: true });
/******/ 	};
/******/ 	
/************************************************************************/
let __webpack_exports__ = {};
// This entry needs to be wrapped in an IIFE because it needs to be in strict mode.
(() => {
"use strict";
/*!*************************!*\
  !*** ./client/index.js ***!
  \*************************/
__webpack_require__.r(__webpack_exports__);
/* harmony import */ var camunda_modeler_plugin_helpers__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! camunda-modeler-plugin-helpers */ "../../../node_modules/camunda-modeler-plugin-helpers/index.js");
/* harmony import */ var _TestClient__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(/*! ./TestClient */ "./client/TestClient.js");
/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */



(0,camunda_modeler_plugin_helpers__WEBPACK_IMPORTED_MODULE_0__.registerClientExtension)(_TestClient__WEBPACK_IMPORTED_MODULE_1__["default"]);
})();

/******/ })()
;
//# sourceMappingURL=client.js.map