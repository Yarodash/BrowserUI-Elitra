// The extension's content script without the badge and the page scripts, for a lab page (bundled by run.py, loaded by runtime.js).
import { S } from '../../extension/src/core.js';
import { kvChanged } from '../../extension/src/rpc.js';
import { connect } from '../../extension/src/client.js';
import * as cursor from '../../extension/src/cursor.js';

S.tab = 'tlab'; S.shared = true;
connect();
window.labAgent = {
  acCursors: cursor.acCursors, acFeedLog: cursor.acFeedLog,
  get root() { return cursor.acRoot; }, get host() { return cursor.acHost; },
  setGlow: (on) => kvChanged({ glow: { newValue: on } }, 'local'),
};
