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
 * Utilities to move variables between the main thread and a worker.
 *
 * Variables reference live model elements (`origin`, `scope`, `usedBy`, ...)
 * and providers (`provider`). Neither can be structured-cloned, so they are
 * replaced with markers on the way out and resolved again on the way in.
 */

const REF = '$ref';
const PROVIDER = '$provider';


/**
 * Create a marker for a model element.
 *
 * @param {string} id
 *
 * @return {Object}
 */
export function ref(id) {
  return { [ REF ]: id };
}

/**
 * Create a marker for a provider.
 *
 * @param {string|number} token
 *
 * @return {Object}
 */
export function providerRef(token) {
  return { [ PROVIDER ]: token };
}

/**
 * Deep-copy a value into a structured-cloneable form.
 *
 * Shared objects stay shared in the copy. Functions without a replacement are dropped.
 *
 * @param {any} value
 * @param {(value: Object|Function) => any} replace returns a replacement or `undefined`
 *
 * @return {any}
 */
export function serialize(value, replace, memo = new Map()) {

  if (value === null || (typeof value !== 'object' && typeof value !== 'function')) {
    return value;
  }

  if (memo.has(value)) {
    return memo.get(value);
  }

  const replacement = replace(value);

  if (replacement !== undefined) {
    memo.set(value, replacement);

    return replacement;
  }

  if (typeof value === 'function') {
    return undefined;
  }

  if (Array.isArray(value)) {
    const copy = [];

    memo.set(value, copy);

    for (const entry of value) {
      const serialized = serialize(entry, replace, memo);

      if (serialized !== undefined) {
        copy.push(serialized);
      }
    }

    return copy;
  }

  const copy = {};

  memo.set(value, copy);

  for (const key of Object.keys(value)) {
    const serialized = serialize(value[key], replace, memo);

    if (serialized !== undefined) {
      copy[key] = serialized;
    }
  }

  return copy;
}

/**
 * Resolve markers created by `serialize` in place.
 *
 * Unresolvable element markers (e.g. removed elements) are dropped from
 * arrays and become `undefined` elsewhere.
 *
 * @param {any} value
 * @param {Object} resolvers
 * @param {(id: string) => Object|undefined} resolvers.element
 * @param {(token: string|number) => Object|Function|undefined} resolvers.provider
 *
 * @return {any}
 */
export function deserialize(value, resolvers, visited = new Set()) {

  if (value === null || typeof value !== 'object') {
    return value;
  }

  if (REF in value) {
    return resolvers.element(value[ REF ]);
  }

  if (PROVIDER in value) {
    return resolvers.provider(value[ PROVIDER ]);
  }

  if (visited.has(value)) {
    return value;
  }

  visited.add(value);

  if (Array.isArray(value)) {
    let index = 0;

    for (const entry of value) {
      const resolved = deserialize(entry, resolvers, visited);

      if (resolved !== undefined) {
        value[index++] = resolved;
      }
    }

    value.length = index;

    return value;
  }

  for (const key of Object.keys(value)) {
    value[key] = deserialize(value[key], resolvers, visited);
  }

  return value;
}

/**
 * @param {any} value
 *
 * @return {boolean}
 */
export function isModdleElement(value) {
  return !!value && typeof value.$instanceOf === 'function';
}

/**
 * Index all elements with an ID contained in the given model element.
 *
 * @param {Object} root
 *
 * @return {Map<string, Object>}
 */
export function indexById(root) {
  const elementsById = new Map();
  const visited = new Set();

  const stack = [ root ];

  while (stack.length) {
    const element = stack.pop();

    if (!element || typeof element !== 'object' || visited.has(element)) {
      continue;
    }

    visited.add(element);

    if (Array.isArray(element)) {
      stack.push(...element);

      continue;
    }

    if (!isModdleElement(element)) {
      continue;
    }

    if (element.id && !elementsById.has(element.id)) {
      elementsById.set(element.id, element);
    }

    // containment only; `$parent`, `$attrs` and references are not enumerable
    for (const key of Object.keys(element)) {
      const child = element[key];

      if (child && typeof child === 'object') {
        stack.push(child);
      }
    }
  }

  return elementsById;
}

/**
 * Return the element and all its (nested) flow elements.
 *
 * Mirrors the elements `getProcessVariables` of `@bpmn-io/extract-process-variables`
 * passes to variable extractors, cf. its `selfAndAllFlowElements`.
 *
 * @param {Object} rootElement
 *
 * @return {Array<Object>}
 */
export function selfAndAllFlowElements(rootElement) {
  const elements = [];
  const visited = new Set();

  // pre-order, depth-first, like the extractor
  function visit(element) {
    if (!element || visited.has(element)) {
      return;
    }

    visited.add(element);
    elements.push(element);

    (element.flowElements || []).forEach(visit);
  }

  visit(rootElement);

  return elements;
}
