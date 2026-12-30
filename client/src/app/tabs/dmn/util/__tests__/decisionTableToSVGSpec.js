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

import DmnViewer from 'dmn-js/lib/Viewer';

import decisionTableToSVG from '../decisionTableToSVG';

import diagramXML from './decisionTable.dmn';


describe('tabs/dmn/util - decisionTableToSVG', function() {

  let decisions,
      svg;

  beforeEach(async function() {
    decisions = await getDecisions(diagramXML);
  });

  afterEach(function() {
    svg.remove();
  });


  it('should show name and hit policy', function() {

    // when
    svg = render(decisions.Surcharge);

    // then
    const [ title ] = getTexts(svg);

    expect(title).to.eql([
      [ 'Surcharge <EU & overseas>', 'Hit policy: Collect (Sum)' ]
    ]);
  });


  it('should show clauses', function() {

    // when
    svg = render(decisions.Surcharge);

    // then
    const [ , clauses ] = getTexts(svg);

    expect(clauses).to.eql([
      [],
      [ 'When', 'Destination region', '"Domestic","Europe","Asia","North America","South America"' ],
      [ 'And', 'parcel.weight', 'number' ],
      [ 'Then', 'Surcharge', 'number' ],
      [ 'And', 'note', 'string' ],
      [ 'Annotations' ]
    ]);
  });


  it('should show rules', function() {

    // when
    svg = render(decisions.Surcharge);

    // then
    const [ , , ...rules ] = getTexts(svg);

    expect(rules).to.eql([
      [
        [ '1' ],
        [ '"Domestic"' ],
        [ '-' ],
        [ '0' ],
        [ '' ],
        [ 'Free within the country' ]
      ],
      [
        [ '2' ],
        [ 'not("Domestic")' ],
        [ ']5..30]' ],
        [ '12.5' ],
        [ '"tracked"' ],
        [ '' ]
      ]
    ]);
  });


  it('should show table without inputs and rules', function() {

    // when
    svg = render(decisions.Empty);

    // then
    expect(getTexts(svg)).to.eql([
      [ [ 'Empty', 'Hit policy: Unique' ] ],
      [ [], [ 'Then', 'Output', 'string' ], [ 'Annotations' ] ]
    ]);
  });


  it('should use column widths of the table', function() {

    // when
    svg = render(decisions.Surcharge);

    // then
    const [ , clauses ] = getCells(svg);

    expect(clauses.map(cell => cell.querySelector('rect').width.baseVal.value)).to.eql([
      56,
      230,
      192,
      192,
      192,
      300
    ]);
  });


  it('should separate inputs from outputs, and clauses from rules', function() {

    // when
    svg = render(decisions.Surcharge);

    // then
    const [ , clauses, rule, nextRule ] = getCells(svg);

    const [ index, region, weight, amount, note ] = clauses;

    expect(getGap(index, region)).to.eql({ x: 0, y: 0 });
    expect(getGap(region, weight)).to.eql({ x: 0, y: 0 });
    expect(getGap(weight, amount)).to.eql({ x: 2, y: 0 });
    expect(getGap(amount, note)).to.eql({ x: 0, y: 0 });

    expect(getGap(index, rule[ 0 ])).to.eql({ x: 0, y: 2 });
    expect(getGap(rule[ 0 ], nextRule[ 0 ])).to.eql({ x: 0, y: 0 });
  });


  it('should keep line breaks', function() {

    // when
    svg = render(decisions.LongTexts);

    // then
    const [ , , [ , , price ] ] = getCells(svg);

    expect(getLines(price)).to.eql([
      'if weight > 20',
      'then 80',
      'else 45'
    ]);
  });


  it('should wrap long texts', function() {

    // when
    svg = render(decisions.LongTexts);

    // then
    const [ , , [ , express, , annotation ] ] = getCells(svg);

    expect(getLines(express)).to.have.length.above(1);
    expect(getLines(express).join('')).to.equal('AVeryLongIdentifierThatDoesNotFitIntoTheColumn');

    expect(getLines(annotation)).to.have.length.above(1);
    expect(getLines(annotation).join('')).to.equal(
      'Parcels that exceed the maximum weight are handed over to a freight carrier, who charges by distance.'
    );
  });


  for (const id of [ 'Surcharge', 'LongTexts' ]) {

    it(`should fit texts into cells <${ id }>`, function() {

      // when
      svg = render(decisions[ id ]);

      // then
      for (const cell of getCells(svg).flat()) {
        const { height, width } = cell.querySelector('rect').getBBox();

        for (const text of cell.querySelectorAll('text')) {
          const bounds = text.getBBox(),
                { x, y } = getPosition(text);

          expect(x + bounds.x, text.textContent).to.be.at.least(0);
          expect(y + bounds.y, text.textContent).to.be.at.least(0);
          expect(x + bounds.x + bounds.width, text.textContent).to.be.at.most(width);
          expect(y + bounds.y + bounds.height, text.textContent).to.be.at.most(height);
        }
      }
    });

  }


  it('should fit table into image', function() {

    // when
    svg = render(decisions.Surcharge);

    // then
    const table = svg.getBBox(),
          image = svg.viewBox.baseVal;

    expect(svg.width.baseVal.value).to.equal(image.width);
    expect(svg.height.baseVal.value).to.equal(image.height);

    expect(table.x).to.be.above(image.x);
    expect(table.y).to.be.above(image.y);
    expect(table.x + table.width).to.be.below(image.x + image.width);
    expect(table.y + table.height).to.be.below(image.y + image.height);
  });

});


// helpers //////////

async function getDecisions(xml) {
  const viewer = new DmnViewer();

  await viewer.importXML(xml, { open: false });

  const { drgElement } = viewer.getDefinitions();

  viewer.destroy();

  return Object.fromEntries(drgElement.map(decision => [ decision.id, decision ]));
}

/**
 * Render the image as it is written to the file.
 */
function render(decision) {
  const { documentElement } = new DOMParser().parseFromString(
    decisionTableToSVG(decision),
    'image/svg+xml'
  );

  return document.body.appendChild(document.importNode(documentElement, true));
}

/**
 * Get cells of the table, row by row.
 */
function getCells(svg) {
  const cells = [ ...svg.querySelectorAll('g') ];

  return [ ...Map.groupBy(cells, cell => getPosition(cell).y).values() ];
}

/**
 * Get texts of the cells, row by row.
 */
function getTexts(svg) {
  return getCells(svg).map(
    cells => cells.map(
      cell => [ ...cell.querySelectorAll('text') ].map(text => getLines(text).join(''))
    )
  );
}

function getLines(element) {
  return [ ...element.querySelectorAll('tspan') ].map(line => line.textContent);
}

/**
 * Get distance between a cell and the one next to it, or below it.
 */
function getGap(cell, otherCell) {
  const { height, width } = cell.querySelector('rect').getBBox();

  const { x, y } = getPosition(cell),
        { x: otherX, y: otherY } = getPosition(otherCell);

  return {
    x: otherX === x ? 0 : otherX - x - width,
    y: otherY === y ? 0 : otherY - y - height
  };
}

function getPosition(element) {
  const { e: x, f: y } = element.transform.baseVal.consolidate().matrix;

  return { x, y };
}
