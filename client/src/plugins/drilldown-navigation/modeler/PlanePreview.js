/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import { getBBox } from 'diagram-js/lib/util/Elements';
import { escapeCSS } from 'diagram-js/lib/util/EscapeUtil';

const SVG_NS = 'http://www.w3.org/2000/svg';

const PADDING = 20;

const NON_VISUALS = '.djs-hit, .djs-outline, .djs-bendpoints, .djs-segment-dragger, .djs-resizer';

/**
 * Renders a level of the diagram as a stand-alone SVG.
 */
export default function PlanePreview(canvas, elementRegistry) {
  this._canvas = canvas;
  this._elementRegistry = elementRegistry;
}

PlanePreview.$inject = [ 'canvas', 'elementRegistry' ];

/**
 * @param {string} rootId
 * @param {string} [highlightId] element to highlight
 *
 * @return {SVGElement|null}
 */
PlanePreview.prototype.render = function(rootId, highlightId) {
  const canvas = this._canvas,
        elementRegistry = this._elementRegistry;

  const root = canvas.getRootElements().find(root => root.id === rootId);

  if (!root || !root.children.length) {
    return null;
  }

  const layer = elementRegistry.getGraphics(root);

  const content = layer.cloneNode(true);

  content.removeAttribute('display');
  content.removeAttribute('style');
  content.querySelectorAll(NON_VISUALS).forEach(node => node.remove());

  const highlight = highlightId && content.querySelector(`[data-element-id="${ escapeCSS(highlightId) }"]`);

  if (highlight) {
    highlight.classList.add('dn-preview-highlight');
  }

  const { x, y, width, height } = getBBox(root.children);

  const svg = document.createElementNS(SVG_NS, 'svg');

  svg.setAttribute('viewBox', [
    x - PADDING,
    y - PADDING,
    width + PADDING * 2,
    height + PADDING * 2
  ].join(' '));

  // markers (arrow heads) are referenced from the canvas definitions
  const defs = canvas._svg.querySelector('defs');

  if (defs) {
    svg.appendChild(defs.cloneNode(true));
  }

  svg.appendChild(content);

  return svg;
};
