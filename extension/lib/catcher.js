// SPDX-License-Identifier: GPL-2.0-or-later
//
// The catcher: an invisible, reactive, full-stage actor shown while the trigger is
// held. Mutter delivers pointer events for client windows straight to the client,
// before any extension filter sees them (Stage 0 result, Description.md → "Input
// path"). With the catcher on top, a trigger press lands on a shell actor and
// reaches our event filter instead.
//
// A catcher that stays visible would swallow every click on the desktop, so the
// owner must hide it whenever the trigger is not held (see InputFilter failsafe).

import Clutter from 'gi://Clutter';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export class Catcher {
    constructor() {
        this._actor = new St.Widget({
            name: 'gridwell-catcher',
            reactive: true,
            visible: false,
        });
        this._actor.add_constraint(new Clutter.BindConstraint({
            source: global.stage,
            coordinate: Clutter.BindCoordinate.ALL,
        }));
        Main.layoutManager.uiGroup.add_child(this._actor);
    }

    get actor() {
        return this._actor;
    }

    get visible() {
        return !!this._actor?.visible;
    }

    show() {
        if (!this._actor || this._actor.visible)
            return false;
        // Shell UI (menus, OSDs) may have been added above us since the last show.
        Main.layoutManager.uiGroup.set_child_above_sibling(this._actor, null);
        this._actor.show();
        return true;
    }

    hide() {
        if (!this._actor || !this._actor.visible)
            return false;
        this._actor.hide();
        return true;
    }

    destroy() {
        this._actor?.destroy();
        this._actor = null;
    }
}
