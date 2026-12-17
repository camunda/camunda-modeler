/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

/**
 * @typedef {import('./types').ConnectionCheckResult} ConnectionCheckResult
 */

import React from 'react';
import { utmTag } from '../../../util/utmTag';


export const TROUBLESHOOTING_URL = utmTag('https://docs.camunda.io/docs/components/modeler/desktop-modeler/troubleshooting/#i-cannot-connect-to-zeebe');

export const GRPC_URL_TROUBLESHOOTING_URL = utmTag('https://docs.camunda.io/docs/components/modeler/desktop-modeler/troubleshooting/#grpc-connections-are-not-supported');

export const NO_REST_API_TROUBLESHOOTING_URL = utmTag('https://docs.camunda.io/docs/components/modeler/desktop-modeler/troubleshooting/#no-camunda-8-rest-api-found');

export const CONNECTION_CHECK_ERROR_REASONS = {
  UNKNOWN: 'UNKNOWN',
  CONTACT_POINT_UNAVAILABLE: 'CONTACT_POINT_UNAVAILABLE',
  CLUSTER_UNAVAILABLE: 'CLUSTER_UNAVAILABLE',
  CLUSTER_TEMPORARILY_UNAVAILABLE: 'CLUSTER_TEMPORARILY_UNAVAILABLE',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  OAUTH_URL: 'OAUTH_URL',
  UNSUPPORTED_ENGINE: 'UNSUPPORTED_ENGINE',
  INVALID_CLIENT_ID: 'INVALID_CLIENT_ID',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  NO_CONFIG: 'NO_CONFIG',
  INVALID_CONFIGURATION: 'INVALID_CONFIGURATION',
  GRPC_URL: 'GRPC_URL',
  NO_REST_API: 'NO_REST_API'
};

export const CONNECTION_CHECK_ERROR_MESSAGES = {
  [ CONNECTION_CHECK_ERROR_REASONS.CONTACT_POINT_UNAVAILABLE ]: 'Cannot connect to the Camunda 8 instance.',
  [ CONNECTION_CHECK_ERROR_REASONS.CLUSTER_UNAVAILABLE ]: 'Cannot connect to the Camunda 8 instance.',
  [ CONNECTION_CHECK_ERROR_REASONS.CLUSTER_TEMPORARILY_UNAVAILABLE ]: 'The Camunda 8 instance is temporarily unavailable. It may be paused or starting up.',
  [ CONNECTION_CHECK_ERROR_REASONS.UNAUTHORIZED ]: 'Credentials rejected by server.',
  [ CONNECTION_CHECK_ERROR_REASONS.FORBIDDEN ]: 'This user is not permitted to deploy. Please use different credentials or get this user enabled to deploy.',
  [ CONNECTION_CHECK_ERROR_REASONS.OAUTH_URL ]: 'Cannot connect to OAuth token endpoint.',
  [ CONNECTION_CHECK_ERROR_REASONS.UNKNOWN ]: 'Unknown error. Please check Camunda 8 status.',
  [ CONNECTION_CHECK_ERROR_REASONS.UNSUPPORTED_ENGINE ]: 'Unsupported Camunda 8 version.',
  [ CONNECTION_CHECK_ERROR_REASONS.INVALID_CLIENT_ID ]: 'Invalid Client ID.',
  [ CONNECTION_CHECK_ERROR_REASONS.INVALID_CREDENTIALS ]: 'The client secret is not valid for the client ID provided.',
  [ CONNECTION_CHECK_ERROR_REASONS.NO_CONFIG ]: 'No connection configured.',
  [ CONNECTION_CHECK_ERROR_REASONS.INVALID_CONFIGURATION ]: 'Connection configuration is invalid.',
  [ CONNECTION_CHECK_ERROR_REASONS.GRPC_URL ]: 'gRPC connections are not supported. Use the REST API URL of your Camunda 8 instance.',
  [ CONNECTION_CHECK_ERROR_REASONS.NO_REST_API ]: 'No Camunda 8 REST API found at this URL.'
};

export function getConnectionCheckFieldErrors(connectionCheckResult) {
  if (!connectionCheckResult) {
    return null;
  }

  const {
    success,
    reason
  } = connectionCheckResult;

  if (success) {
    return null;
  }



  const errorMessage = CONNECTION_CHECK_ERROR_MESSAGES[ reason ] || CONNECTION_CHECK_ERROR_MESSAGES.UNKNOWN;

  const errorMessageWithTroubleshootLink = <>{errorMessage} <a href={ TROUBLESHOOTING_URL }>Troubleshoot</a></>;

  switch (reason) {
  case CONNECTION_CHECK_ERROR_REASONS.GRPC_URL: {
    const errorMessageWithGrpcLink = <>{errorMessage} <a href={ GRPC_URL_TROUBLESHOOTING_URL }>Troubleshoot</a></>;

    return {
      _mainError: errorMessageWithGrpcLink,
      camundaCloudClusterUrl: errorMessageWithGrpcLink,
      contactPoint: errorMessageWithGrpcLink
    };
  }

  case CONNECTION_CHECK_ERROR_REASONS.NO_REST_API: {
    const errorMessageWithNoRestApiLink = <>{errorMessage} <a href={ NO_REST_API_TROUBLESHOOTING_URL }>Troubleshoot</a></>;

    return {
      _mainError: errorMessageWithNoRestApiLink,
      contactPoint: errorMessageWithNoRestApiLink
    };
  }

  case CONNECTION_CHECK_ERROR_REASONS.INVALID_CONFIGURATION:
  case CONNECTION_CHECK_ERROR_REASONS.NO_CONFIG:
    return {
      _mainError: errorMessage,
    };

  case CONNECTION_CHECK_ERROR_REASONS.CONTACT_POINT_UNAVAILABLE:
    return {
      _mainError: errorMessageWithTroubleshootLink,
      contactPoint: errorMessageWithTroubleshootLink,
      plainError: errorMessage,
    };

  case CONNECTION_CHECK_ERROR_REASONS.CLUSTER_UNAVAILABLE:
    return {
      _mainError: errorMessageWithTroubleshootLink,
      camundaCloudClusterUrl: errorMessageWithTroubleshootLink
    };

  case CONNECTION_CHECK_ERROR_REASONS.CLUSTER_TEMPORARILY_UNAVAILABLE:
    return {
      _mainError: errorMessageWithTroubleshootLink,
      camundaCloudClusterUrl: errorMessageWithTroubleshootLink,
      contactPoint: errorMessageWithTroubleshootLink,
      plainError: errorMessage,
    };

  case CONNECTION_CHECK_ERROR_REASONS.UNSUPPORTED_ENGINE:
    return {
      _mainError: errorMessage,
      camundaCloudClusterUrl: errorMessage,
      contactPoint: errorMessage
    };
  case CONNECTION_CHECK_ERROR_REASONS.UNAUTHORIZED:
  case CONNECTION_CHECK_ERROR_REASONS.FORBIDDEN:

    return {
      _mainError: errorMessage,
      audience: errorMessage,
      camundaCloudClientId: errorMessage,
      camundaCloudClientSecret: errorMessage,
      clientId: errorMessage,
      clientSecret: errorMessage,
      scope: errorMessage
    };

  case CONNECTION_CHECK_ERROR_REASONS.OAUTH_URL:
    return {
      _mainError: errorMessage,
      oauthURL: errorMessage
    };
  case CONNECTION_CHECK_ERROR_REASONS.INVALID_CLIENT_ID:
    return {
      _mainError: errorMessage,
      camundaCloudClientId: errorMessage
    };
  case CONNECTION_CHECK_ERROR_REASONS.INVALID_CREDENTIALS:
    return {
      _mainError: errorMessage,
      camundaCloudClientSecret: errorMessage
    };
  case CONNECTION_CHECK_ERROR_REASONS.UNKNOWN:
  default:
    return {
      _mainError: errorMessageWithTroubleshootLink,
      camundaCloudClusterUrl: errorMessageWithTroubleshootLink,
      contactPoint: errorMessageWithTroubleshootLink,
      oauthURL: errorMessageWithTroubleshootLink
    };
  }
}
