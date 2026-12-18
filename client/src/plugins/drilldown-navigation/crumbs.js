/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

const PREVIEW_DELAY = 300;

/**
 * @typedef { {
 *   name: string,
 *   title?: string,
 *   current?: boolean,
 *   external?: boolean,
 *   fileStart?: boolean,
 *   onClick?: () => void,
 *   getPreview?: () => SVGElement | null
 * } } RenderedCrumb
 */

/**
 * Render breadcrumbs into the given list. Navigable crumbs show a preview of
 * their level, with the element that leads down highlighted, on hover.
 *
 * @param {HTMLElement} list
 * @param {RenderedCrumb[]} crumbs
 */
export function renderCrumbs(list, crumbs) {
  hidePreview(list);

  list.innerHTML = '';

  crumbs.forEach(crumb => {
    const li = document.createElement('li');

    const link = document.createElement(crumb.current ? 'span' : 'a');

    link.className = 'bjs-crumb';
    link.textContent = crumb.name;
    link.title = crumb.title || crumb.name;

    li.classList.toggle('dn-crumb-external', !!crumb.external);
    li.classList.toggle('dn-crumb-file-start', !!crumb.fileStart);

    if (!crumb.current) {
      link.href = '#';

      link.addEventListener('click', event => {
        event.preventDefault();

        hidePreview(list);

        crumb.onClick();
      });

      if (crumb.getPreview) {
        li.addEventListener('mouseenter', () => schedulePreview(list, li, crumb));
        li.addEventListener('mouseleave', () => hidePreview(list));
      }
    }

    li.appendChild(link);
    list.appendChild(li);
  });
}

function schedulePreview(list, li, crumb) {
  hidePreview(list);

  list._dnPreviewTimeout = setTimeout(() => {
    const svg = crumb.getPreview();

    if (!svg || !list.isConnected) {
      return;
    }

    const preview = document.createElement('div');

    preview.className = 'dn-crumb-preview';
    preview.appendChild(svg);

    const host = list.parentNode;

    host.appendChild(preview);

    const hostBounds = host.getBoundingClientRect(),
          crumbBounds = li.getBoundingClientRect();

    preview.style.left = `${ crumbBounds.left - hostBounds.left }px`;

    // open upwards if there is no room below
    const below = crumbBounds.bottom - hostBounds.top + 8;

    preview.style.top = below + preview.offsetHeight > hostBounds.height
      ? `${ crumbBounds.top - hostBounds.top - preview.offsetHeight - 8 }px`
      : `${ below }px`;

    list._dnPreview = preview;
  }, PREVIEW_DELAY);
}

function hidePreview(list) {
  clearTimeout(list._dnPreviewTimeout);

  if (list._dnPreview) {
    list._dnPreview.remove();
    list._dnPreview = null;
  }
}
