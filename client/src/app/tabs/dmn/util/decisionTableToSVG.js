/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import TextUtil from 'diagram-js/lib/util/Text';

import {
  append as svgAppend,
  attr as svgAttr,
  create as svgCreate
} from 'tiny-svg';

// default widths of the decision table editor
const INDEX_WIDTH = 56,
      CLAUSE_WIDTH = 192,
      ANNOTATIONS_WIDTH = 400;

const CELL_PADDING = 8,
      TEXT_SPACING = 8;

// separates inputs from outputs, and clauses from rules
const DOUBLE_LINE_WIDTH = 2;

// half a pixel keeps the table lines sharp
const EXPORT_PADDING = 5.5;

const TEXT_COLOR = 'rgb(34, 36, 42)',
      LINE_COLOR = 'rgb(200, 200, 205)',
      CELL_COLOR = 'white',
      ALTERNATIVE_CELL_COLOR = 'rgb(248, 248, 249)';

const textUtil = new TextUtil({
  style: {
    fill: TEXT_COLOR,
    fontFamily: 'Arial, sans-serif',
    lineHeight: 1.2
  }
});

/**
 * @typedef { { text: string, align?: 'left'|'center'|'right', fontSize?: number } } Text
 * @typedef { { x: number, width: number } } Column
 */

/**
 * Create an SVG image of the given decision's table.
 *
 * The image is created from the model, not from the rendered table. It shows
 * the entire table, including texts that are cut off in the editor.
 *
 * @param {ModdleElement} decision
 *
 * @return {string}
 */
export default function decisionTableToSVG(decision) {
  const decisionTable = decision.get('decisionLogic');

  const columns = getColumns(decisionTable);

  const lastColumn = columns[ columns.length - 1 ],
        tableWidth = lastColumn.x + lastColumn.width;

  const svg = svgCreate('svg');

  let y = drawRow(svg, 0, [ { x: 0, width: tableWidth } ], [ [
    { text: decision.get('name') || '', fontSize: 21 },
    { text: `Hit policy: ${ getHitPolicyLabel(decisionTable) }` }
  ] ]);

  y += drawRow(svg, y, columns, columns.map(({ clause }) => clause)) + DOUBLE_LINE_WIDTH;

  decisionTable.get('rule').forEach((rule, index) => {
    const entries = columns.map(({ getEntry }) => [ getEntry(rule, index) ]);

    y += drawRow(svg, y, columns, entries, index % 2 ? ALTERNATIVE_CELL_COLOR : CELL_COLOR);
  });

  // close the gaps that the double lines leave in the table border
  svgAppend(svg, createRect(tableWidth, y, 'none'));

  const width = tableWidth + 2 * EXPORT_PADDING,
        height = y + 2 * EXPORT_PADDING;

  svgAttr(svg, {
    width,
    height,
    viewBox: `${ -EXPORT_PADDING } ${ -EXPORT_PADDING } ${ width } ${ height }`
  });

  return '<?xml version="1.0" encoding="utf-8"?>\n' + new XMLSerializer().serializeToString(svg);
}


// helpers //////////

/**
 * Get the columns of the table, each with the texts of its clause and
 * a function that returns the text of its entry in a rule.
 *
 * @param {ModdleElement} decisionTable
 *
 * @return { (Column & { clause: Text[], getEntry: (rule: ModdleElement, index: number) => Text })[] }
 */
function getColumns(decisionTable) {
  const inputs = decisionTable.get('input'),
        outputs = decisionTable.get('output');

  const columns = [
    {
      width: INDEX_WIDTH,
      clause: [],
      getEntry: (rule, index) => ({ text: `${ index + 1 }`, align: 'right' })
    },
    ...inputs.map((input, index) => {
      const inputExpression = input.get('inputExpression');

      return {
        width: input.get('width') || CLAUSE_WIDTH,
        clause: getClause(
          index ? 'And' : 'When',
          input.get('label') || inputExpression.get('text') || 'Input',
          input.get('inputValues')?.get('text') || inputExpression.get('typeRef')
        ),
        getEntry: rule => ({ text: rule.get('inputEntry')[ index ].get('text') || '-' })
      };
    }),
    ...outputs.map((output, index) => {
      return {
        width: output.get('width') || CLAUSE_WIDTH,
        clause: getClause(
          index ? 'And' : 'Then',
          output.get('label') || output.get('name') || 'Output',
          output.get('outputValues')?.get('text') || output.get('typeRef')
        ),
        getEntry: rule => ({ text: rule.get('outputEntry')[ index ].get('text') || '' })
      };
    }),
    {
      width: decisionTable.get('annotationsWidth') || ANNOTATIONS_WIDTH,
      clause: [ { text: 'Annotations', align: 'center' } ],
      getEntry: rule => ({ text: rule.get('description') || '' })
    }
  ];

  let x = 0;

  return columns.map((column, index) => {
    if (index === inputs.length + 1) {
      x += DOUBLE_LINE_WIDTH;
    }

    column = { ...column, x };

    x += column.width;

    return column;
  });
}

function getClause(conjunction, name, type) {
  return [
    { text: conjunction, fontSize: 12 },
    { text: name, fontSize: 16, align: 'center' },
    { text: type || '', fontSize: 12, align: 'right' }
  ];
}

function getHitPolicyLabel(decisionTable) {
  const aggregation = decisionTable.get('aggregation');

  return capitalize(decisionTable.get('hitPolicy')) + (
    aggregation ? ` (${ capitalize(aggregation) })` : ''
  );
}

function capitalize(string) {
  return string.charAt(0) + string.slice(1).toLowerCase();
}

/**
 * Draw a row that is as high as its highest cell.
 *
 * @param {SVGElement} parent
 * @param {number} y
 * @param {Column[]} columns
 * @param {Text[][]} cells texts per column
 * @param {string} [fill]
 *
 * @return {number} height of the row
 */
function drawRow(parent, y, columns, cells, fill = CELL_COLOR) {
  const layouts = cells.map((texts, index) => layoutTexts(texts, columns[ index ].width - 2 * CELL_PADDING));

  const height = Math.ceil(Math.max(...layouts.map(({ height }) => height))) + 2 * CELL_PADDING;

  layouts.forEach(({ height: textsHeight, texts }, index) => {
    const { x, width } = columns[ index ];

    const cell = svgCreate('g', { transform: `translate(${ x }, ${ y })` });

    svgAppend(cell, createRect(width, height, fill));

    texts.forEach(({ element, y }) => {
      svgAttr(element, {
        transform: `translate(${ CELL_PADDING }, ${ (height - textsHeight) / 2 + y })`
      });

      svgAppend(cell, element);
    });

    svgAppend(parent, cell);
  });

  return height;
}

/**
 * Stack texts, wrapped to the given width.
 *
 * @param {Text[]} texts
 * @param {number} width
 *
 * @return { { height: number, texts: { element: SVGElement, y: number }[] } }
 */
function layoutTexts(texts, width) {
  let height = 0;

  const layouts = texts.map(({ text, align = 'left', fontSize = 14 }, index) => {
    const y = index ? height + TEXT_SPACING : 0;

    const { dimensions, element } = textUtil.layoutText(text, {
      align: `${ align }-top`,
      box: { width },
      style: { fontSize }
    });

    height = y + dimensions.height;

    return { element, y };
  });

  return { height, texts: layouts };
}

function createRect(width, height, fill) {
  return svgCreate('rect', { width, height, fill, stroke: LINE_COLOR });
}
