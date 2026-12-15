'use strict';
/* library/share.js: share panel */

function shareHtml() {
  const m = R3.me, you = !m.known ? 'I could not tell what access you have here.' : m.owner ? 'You own this library.' : m.edit ? 'You can edit this library.' : 'You have view-only access' + (m.write ? ', and you can add comments.' : '.');
  return '<h3>Share with your team</h3><p>' + esc(you) + '</p>' +
    '<p>Sharing is done from Claude’s own Share button on this page (top right, outside the app). Pick each person’s access there:</p>' +
    '<table class="kv r3t2"><tr><th>Access in Share</th><th>What they can do here</th></tr><tr><td>Viewer</td><td>Open models, views and sheets, measure, search and export. Nothing they do is saved to the library.</td></tr><tr><td>Contributor</td><td>Everything a viewer can, plus add and reply to comments. Models, views, sets, sheets, rates and settings stay read-only for them.</td></tr><tr><td>Editor</td><td>Everything, including adding versions and changing views.</td></tr></table>' +
    '<p class="mute">The library enforces these limits itself, so a viewer or contributor cannot change models or settings even by mistake. The app cannot invite people or make links for you; that stays in Claude’s Share menu.</p>' +
    (sel.size || currentView ? '<div class="r3row">' + (currentView ? '<button data-r3sh="view">Copy link to this viewpoint</button>' : '') + (sel.size ? '<button data-r3sh="sel">Copy link to the selection</button>' : '') + '</div><p class="mute">A link only opens for people the library is shared with.</p>' : '');
}
