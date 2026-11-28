const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createTrayMenuWindow } = require('../electron/desktop/tray-menu-window.cjs');

function fixture() {
  const handlers = new Map(),
    actions = [];
  class Window extends EventEmitter {
    constructor(options) {
      super();
      this.bounds = options;
      this.visible = false;
      this.webContents = new EventEmitter();
      this.webContents.send = () => {};
    }
    isDestroyed() {
      return false;
    }
    isVisible() {
      return this.visible;
    }
    show() {
      this.visible = true;
    }
    hide() {
      this.visible = false;
    }
    focus() {}
    setBounds(bounds) {
      this.bounds = bounds;
    }
    destroy() {
      this.emit('closed');
    }
  }
  const items = [
    { id: 'engine', type: 'normal', enabled: false, click: () => actions.push('engine') },
    {
      id: 'startup',
      type: 'checkbox',
      enabled: true,
      checked: false,
      click: (item) => actions.push(item.checked),
    },
    { id: 'quit', type: 'normal', enabled: true, click: () => actions.push('quit') },
  ];
  const popup = createTrayMenuWindow({
    BrowserWindow: Window,
    ipcMain: { handle: (name, callback) => handlers.set(name, callback) },
    screen: {
      getCursorScreenPoint: () => ({ x: -1910, y: 1030 }),
      getDisplayNearestPoint: () => ({ workArea: { x: -1920, y: 0, width: 1920, height: 1040 } }),
    },
    load() {},
    settings: { snapshot: () => ({ theme: 'dark' }) },
    system: () => ({}),
    getMenu: () => ({ items }),
  });
  popup.open();
  popup.window.webContents.emit('did-finish-load');
  return {
    popup,
    actions,
    call: (channel, sender, ...args) => handlers.get('tray-menu:' + channel)({ sender }, ...args),
  };
}

test('tray IPC rejects other renderers, disabled commands, unknown IDs and hidden-menu actions', () => {
  const { popup, actions, call } = fixture();
  const sender = popup.window.webContents;
  assert.equal(call('get', {}), null);
  call('action', {}, 'quit');
  call('action', sender, 'engine');
  call('action', sender, '__proto__');
  assert.deepEqual(actions, []);
  popup.hide();
  call('action', sender, 'quit');
  assert.deepEqual(actions, []);
});

test('tray checkbox toggles once, actions dismiss and placement stays in a negative-coordinate monitor', () => {
  const { popup, actions, call } = fixture();
  const bounds = popup.window.bounds;
  assert.ok(bounds.x >= -1912 && bounds.x + bounds.width <= -8);
  assert.ok(bounds.y >= 8 && bounds.y + bounds.height <= 1032);
  call('action', popup.window.webContents, 'startup');
  assert.deepEqual(actions, [true]);
  assert.equal(popup.window.isVisible(), false);
  popup.open();
  call('action', popup.window.webContents, 'startup');
  assert.deepEqual(actions, [true, false]);
});
