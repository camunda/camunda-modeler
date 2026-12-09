/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import { AUTH_TYPES, TARGET_TYPES } from '../../../remote/ZeebeAPI';
import { generateId } from '../../../util';

const LABELS = {
  AUTHENTICATION: 'Authentication',
  AUTH_TYPE_BASIC_AUTH: 'Basic',
  AUTH_TYPE_NONE: 'None',
  AUTH_TYPE_OAUTH: 'OAuth',
  BASIC_AUTH_PASSWORD: 'Password',
  BASIC_AUTH_USERNAME: 'Username',
  CAMUNDA_CLOUD: 'Camunda 8 SaaS',
  CLIENT_ID: 'Client ID',
  CLIENT_SECRET: 'Client secret',
  CONNECTION_URL: 'Connection URL',
  OAUTH_AUDIENCE: 'OAuth audience',
  OAUTH_SCOPE: 'OAuth scope',
  OAUTH_URL: 'OAuth token URL',
  SELF_HOSTED: 'Camunda 8 Self-Managed',
  TARGET: 'Target',
  TENANT_ID: 'Logical Tenant ID',
  OPERATE_URL: 'Operate URL',
  TASKLIST_URL: 'Tasklist URL'
};

const HINTS = {
  CONNECTION_URL: 'http://localhost:8080/v2',
  STORED_SECRET: 'Stored. Enter a new value to replace it.',
  TENANT_ID: 'Optional',
  OPERATE_URL: 'Optional',
  TASKLIST_URL: 'Optional'
};

const VALIDATION_ERROR_MESSAGES = {
  AUDIENCE_MUST_NOT_BE_EMPTY: 'Audience must not be empty.',
  BASIC_AUTH_PASSWORD_MUST_NOT_BE_EMPTY: 'Password must not be empty.',
  BASIC_AUTH_USERNAME_MUST_NOT_BE_EMPTY: 'Username must not be empty.',
  CLIENT_ID_MUST_NOT_BE_EMPTY: 'Client ID must not be empty.',
  CLIENT_SECRET_MUST_NOT_BE_EMPTY: 'Client secret must not be empty.',
  CONNECTION_URL_MUST_BE_VALID_CLOUD_URL: 'Must be a valid Camunda 8 SaaS URL.',
  CONTACT_POINT_MUST_BE_URL: 'Connection URL must be a valid URL starting with "http://" or "https://".',
  OPERATE_URL_MUST_BE_URL: 'Operate URL must be a valid URL starting with "http://" or "https://".',
  TASKLIST_URL_MUST_BE_URL: 'Tasklist URL must be a valid URL starting with "http://" or "https://".',
  CONTACT_POINT_MUST_NOT_BE_EMPTY: 'URL must not be empty.',
  CONNECTION_URL_MUST_NOT_BE_EMPTY: 'URL must not be empty.',
  MUST_PROVIDE_A_VALUE: 'Must provide a value.',
  OAUTH_URL_MUST_NOT_BE_EMPTY: 'OAuth URL must not be empty.',
  TENANT_ID_INVALID: 'Logical Tenant ID must be 31 characters or fewer and contain only alphanumeric characters, dots (.), dashes (-), or underscores (_).'
};

const REGEXES = {
  URL: /^https?:\/\//,
  OPTIONAL_HTTP_URL: /^$|^https?:\/\/\S+$/,
  CAMUNDA_CLOUD_URL: /^https:\/\/[a-z]+-\d+\.(zeebe|api)\.camunda\.io(:443|)\/[a-z\d-]+(?:\/v2)?\/?$/,
  TENANT_ID: /^$|^[a-zA-Z0-9._-]{1,31}$/
};

export const properties = [
  {
    key: 'targetType',
    type: 'radio',
    label: LABELS.TARGET,
    options: [
      { value: TARGET_TYPES.CAMUNDA_CLOUD, label: LABELS.CAMUNDA_CLOUD },
      { value: TARGET_TYPES.SELF_HOSTED, label: LABELS.SELF_HOSTED }
    ],
    default: TARGET_TYPES.CAMUNDA_CLOUD
  },

  { key: 'camundaCloudClusterUrl',
    type: 'text',
    label: LABELS.CONNECTION_URL,
    condition: { property: 'targetType', equals: TARGET_TYPES.CAMUNDA_CLOUD },
    constraints: {
      notEmpty: VALIDATION_ERROR_MESSAGES.CONNECTION_URL_MUST_NOT_BE_EMPTY,
      pattern: {
        value: REGEXES.CAMUNDA_CLOUD_URL,
        message: VALIDATION_ERROR_MESSAGES.CONNECTION_URL_MUST_BE_VALID_CLOUD_URL
      }
    }
  },
  { key: 'camundaCloudClientId',
    type: 'text',
    label: LABELS.CLIENT_ID,
    condition: { property: 'targetType', equals: TARGET_TYPES.CAMUNDA_CLOUD },
    constraints: {
      notEmpty: VALIDATION_ERROR_MESSAGES.CLIENT_ID_MUST_NOT_BE_EMPTY
    }
  },
  ...secretProperties({
    key: 'camundaCloudClientSecret',
    label: LABELS.CLIENT_SECRET,
    condition: { property: 'targetType', equals: TARGET_TYPES.CAMUNDA_CLOUD },
    storedFlag: 'hasClientSecret',
    emptyMessage: VALIDATION_ERROR_MESSAGES.CLIENT_SECRET_MUST_NOT_BE_EMPTY
  }),

  { key: 'contactPoint',
    type: 'text',
    label: LABELS.CONNECTION_URL,
    condition: { property: 'targetType', equals: TARGET_TYPES.SELF_HOSTED },
    constraints: {
      notEmpty: VALIDATION_ERROR_MESSAGES.CONTACT_POINT_MUST_NOT_BE_EMPTY,
      pattern: {
        value: REGEXES.URL,
        message: VALIDATION_ERROR_MESSAGES.CONTACT_POINT_MUST_BE_URL
      }
    }
  },

  { key: 'tenantId',
    type: 'text',
    label: LABELS.TENANT_ID,
    hint: HINTS.TENANT_ID,
    constraints: {
      pattern: {
        value: REGEXES.TENANT_ID,
        message: VALIDATION_ERROR_MESSAGES.TENANT_ID_INVALID
      }
    }
  },

  { key: 'operateUrl',
    type: 'text',
    label: LABELS.OPERATE_URL,
    hint: HINTS.OPERATE_URL,
    condition: { property: 'targetType', equals: TARGET_TYPES.SELF_HOSTED },
    constraints: {
      pattern: {
        value: REGEXES.OPTIONAL_HTTP_URL,
        message: VALIDATION_ERROR_MESSAGES.OPERATE_URL_MUST_BE_URL
      }
    }
  },

  { key: 'tasklistUrl',
    type: 'text',
    label: LABELS.TASKLIST_URL,
    hint: HINTS.TASKLIST_URL,
    condition: { property: 'targetType', equals: TARGET_TYPES.SELF_HOSTED },
    constraints: {
      pattern: {
        value: REGEXES.OPTIONAL_HTTP_URL,
        message: VALIDATION_ERROR_MESSAGES.TASKLIST_URL_MUST_BE_URL
      }
    }
  },

  { key: 'authType',
    type: 'radio',
    label: LABELS.AUTHENTICATION,
    options: [
      { value: AUTH_TYPES.NONE, label: LABELS.AUTH_TYPE_NONE },
      { value: AUTH_TYPES.BASIC, label: LABELS.AUTH_TYPE_BASIC_AUTH },
      { value: AUTH_TYPES.OAUTH, label: LABELS.AUTH_TYPE_OAUTH }
    ],
    default: AUTH_TYPES.NONE,
    condition: { property: 'targetType', equals: TARGET_TYPES.SELF_HOSTED }
  },

  { key: 'basicAuthUsername',
    type: 'text',
    label: LABELS.BASIC_AUTH_USERNAME,
    condition: {
      allMatch: [
        { property: 'targetType', equals: TARGET_TYPES.SELF_HOSTED },
        { property: 'authType', equals: AUTH_TYPES.BASIC }
      ]
    },
    constraints: {
      notEmpty: VALIDATION_ERROR_MESSAGES.BASIC_AUTH_USERNAME_MUST_NOT_BE_EMPTY
    }
  },
  ...secretProperties({
    key: 'basicAuthPassword',
    label: LABELS.BASIC_AUTH_PASSWORD,
    condition: {
      allMatch: [
        { property: 'targetType', equals: TARGET_TYPES.SELF_HOSTED },
        { property: 'authType', equals: AUTH_TYPES.BASIC }
      ]
    },
    storedFlag: 'hasPassword',
    emptyMessage: VALIDATION_ERROR_MESSAGES.BASIC_AUTH_PASSWORD_MUST_NOT_BE_EMPTY
  }),

  { key: 'clientId',
    type: 'text',
    label: LABELS.CLIENT_ID,
    condition: {
      allMatch: [
        { property: 'targetType', equals: TARGET_TYPES.SELF_HOSTED },
        { property: 'authType', equals: AUTH_TYPES.OAUTH }
      ]
    },
    constraints: {
      notEmpty: VALIDATION_ERROR_MESSAGES.CLIENT_ID_MUST_NOT_BE_EMPTY
    }
  },
  ...secretProperties({
    key: 'clientSecret',
    label: LABELS.CLIENT_SECRET,
    condition: {
      allMatch: [
        { property: 'targetType', equals: TARGET_TYPES.SELF_HOSTED },
        { property: 'authType', equals: AUTH_TYPES.OAUTH }
      ]
    },
    storedFlag: 'hasClientSecret',
    emptyMessage: VALIDATION_ERROR_MESSAGES.CLIENT_SECRET_MUST_NOT_BE_EMPTY
  }),
  { key: 'oauthURL',
    type: 'text',
    label: LABELS.OAUTH_URL,
    condition: {
      allMatch: [
        { property: 'targetType', equals: TARGET_TYPES.SELF_HOSTED },
        { property: 'authType', equals: AUTH_TYPES.OAUTH },
      ]
    },
    constraints: {
      notEmpty: VALIDATION_ERROR_MESSAGES.OAUTH_URL_MUST_NOT_BE_EMPTY
    }
  },
  { key: 'audience',
    type: 'text',
    label: LABELS.OAUTH_AUDIENCE,
    condition: {
      allMatch: [
        { property: 'targetType', equals: TARGET_TYPES.SELF_HOSTED },
        { property: 'authType', equals: AUTH_TYPES.OAUTH },
      ]
    },
    constraints: {
      notEmpty: VALIDATION_ERROR_MESSAGES.AUDIENCE_MUST_NOT_BE_EMPTY
    }
  },
  { key: 'scope',
    type: 'text',
    label: LABELS.OAUTH_SCOPE,
    condition: {
      allMatch: [
        { property: 'targetType', equals: TARGET_TYPES.SELF_HOSTED },
        { property: 'authType', equals: AUTH_TYPES.OAUTH },
      ]
    }
  }
];

/**
 * The connection fields a stored secret belongs to: if one changes, the
 * secret must be entered again.
 */
export const SECRET_SCOPE_KEYS = [
  'targetType',
  'camundaCloudClusterUrl',
  'camundaCloudClientId',
  'contactPoint',
  'authType',
  'basicAuthUsername',
  'clientId',
  'oauthURL',
  'audience',
  'scope'
];

/**
 * A secret field. The Modeler never reads a stored secret back: if one is
 * stored (`storedFlag`), the field starts empty and may stay empty to keep it.
 */
function secretProperties({ key, label, condition, storedFlag, emptyMessage }) {
  const conditions = condition.allMatch || [ condition ];

  return [
    {
      key,
      type: 'password',
      label,
      condition: {
        allMatch: [ ...conditions, { property: storedFlag, oneOf: [ undefined, false ] } ]
      },
      constraints: {
        notEmpty: emptyMessage
      }
    },
    {
      key,
      type: 'password',
      label,
      hint: HINTS.STORED_SECRET,
      condition: {
        allMatch: [ ...conditions, { property: storedFlag, equals: true } ]
      }
    }
  ];
}

export function generateNewElement(elementCount = 0) {
  const defaults = properties
    .reduce((acc, property) => {
      if (property.default !== undefined) {
        acc[property.key] = property.default;
      }
      return acc;
    }, {});

  return { id: generateId(), name: `New connection ${elementCount + 1}`, ...defaults };
}
