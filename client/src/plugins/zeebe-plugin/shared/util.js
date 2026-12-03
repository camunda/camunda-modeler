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
 * @typedef {import('../../../app/zeebe/Deployment').Endpoint} Endpoint
 */

import { CONNECTION_CHECK_ERROR_MESSAGES } from '../deployment-plugin/ConnectionCheckErrors';
import { TARGET_TYPES } from '../../../remote/ZeebeAPI';

const GRPC_SAAS_URL = /^((https|grpcs):\/\/|)[a-z\d-]+\.[a-z]+-\d+\.zeebe\.camunda\.io(:443|)\/?$/;

const GRPC_PORT = '26500';


export function getMessageForReason(reason) {
  return CONNECTION_CHECK_ERROR_MESSAGES[reason] || CONNECTION_CHECK_ERROR_MESSAGES.UNKNOWN;
}

/**
 * Check if a connection is a c8run local connection.
 *
 * Matches if both conditions are true:
 * - contactPoint starts with http://localhost:8080 (protocol + host:port) (case-insensitive)
 * - name starts with "c8run" (case-insensitive)
 *
 * @param {Endpoint} connection
 *
 * @returns {boolean}
 */
export function isC8RunConnection(connection) {
  if (!connection) {
    return false;
  }

  const urlMatches = /^http:\/\/localhost:8080/i.test(connection.contactPoint);
  const nameMatches = /^c8run/i.test(connection.name);

  return urlMatches && nameMatches;
}

/**
 * Check if a connection uses a gRPC address: a SaaS gRPC URL
 * (`<cluster-id>.<region>.zeebe.camunda.io`), a `grpc(s)://` URL, or the
 * default gRPC port. Desktop Modeler connects through the REST API only.
 *
 * @param {Endpoint} connection
 *
 * @returns {boolean}
 */
export function isGrpcConnection(connection) {
  if (!connection) {
    return false;
  }

  const {
    targetType,
    contactPoint = '',
    camundaCloudClusterUrl = ''
  } = connection;

  if (targetType === TARGET_TYPES.CAMUNDA_CLOUD) {
    return GRPC_SAAS_URL.test(camundaCloudClusterUrl);
  }

  if (/^grpcs?:\/\//i.test(contactPoint)) {
    return true;
  }

  try {
    return new URL(contactPoint).port === GRPC_PORT;
  } catch (error) {
    return false;
  }
}
