/**
 * The message tables, assembled from one file per namespace.
 *
 * Split rather than kept in one file because every page conversion adds
 * its own keys. A single table would put all of them in one place that
 * every change has to touch, and would turn reviewing a page's new
 * Vietnamese into a hunt through a two-thousand-line diff. A namespace's
 * keys live in the file its name points at, and retiring a namespace is
 * deleting a file.
 *
 * The exported shape is unchanged -- `{ messages: { en, vi } }` -- so
 * locale.jsx did not have to learn about any of this.
 */

import * as bins from './bins.js';
import * as chrome from './chrome.js';
import * as common from './common.js';
import * as dashboard from './dashboard.js';
import * as data from './data.js';
import * as inventory from './inventory.js';
import * as items from './items.js';
import * as purchaseOrders from './purchaseOrders.js';
import * as orderLineEditor from './orderLineEditor.js';
import * as putaway from './putaway.js';
import * as receiving from './receiving.js';
import * as rma from './rma.js';
import * as salesOrders from './salesOrders.js';
import * as settings from './settings.js';
import * as status from './status.js';
import * as users from './users.js';
import * as warehouseSimulation from './warehouseSimulation.js';
import * as warehouses from './warehouses.js';
import * as zones from './zones.js';

const PARTS = [bins, chrome, common, dashboard, data, inventory, items, orderLineEditor, purchaseOrders, putaway, receiving, rma, salesOrders, settings, status, users, warehouseSimulation, warehouses, zones];

export const messages = {
  en: Object.assign({}, ...PARTS.map((p) => p.en)),
  vi: Object.assign({}, ...PARTS.map((p) => p.vi)),
};
