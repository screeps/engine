const {describe, it, beforeEach} = require('node:test'),
    assert = require('node:assert/strict'),
    _ = require('lodash'),
    utils = require('../../../../../src/utils'),
    driver = utils.getDriver(),
    C = driver.constants,
    movement = require('../../../../../src/processor/intents/movement'),
    bornCreep = require('../../../../../src/processor/intents/spawns/_born-creep'),
    roomsEnv = require('../../../../helpers/mocks/rooms'),
    creepsEnv = require('../../../../helpers/mocks/creeps'),
    spawnsEnv = require('../../../../helpers/mocks/spawns'),
    users = require('../../../../helpers/mocks/users'),
    intents = require('../../../../helpers/mocks/intents'),
    common = require('../../../../helpers/mocks/common');

const OWNER = users.defaultId;
const HOSTILE = 'hostile-user-id';
const SPAWN_X = 16;
const SPAWN_Y = 1;

function neighbor(direction) {
    const [dx, dy] = utils.getOffsetsByDirection(direction);
    return { x: SPAWN_X + dx, y: SPAWN_Y + dy };
}

function createSpawningCreep(spawn, data) {
    return creepsEnv.createCreep('scout', _.merge({
        name: 'newborn',
        user: spawn.user,
        x: spawn.x,
        y: spawn.y,
        spawning: true
    }, data));
}

function createHostile(direction, data) {
    const pos = neighbor(direction);
    return creepsEnv.createCreep('scout', _.merge({
        name: 'invader',
        user: HOSTILE,
        x: pos.x,
        y: pos.y,
        ageTime: 1000,
        _ticksToLive: 1500,
        store: {}
    }, data));
}

function createFriendly(direction, data) {
    const pos = neighbor(direction);
    return creepsEnv.createCreep('scout', _.merge({
        name: 'blocker',
        user: OWNER,
        x: pos.x,
        y: pos.y
    }, data));
}

function createExtension(direction) {
    const pos = neighbor(direction);
    const extension = {
        _id: common.generateId(),
        type: 'extension',
        room: 'E2S7',
        user: OWNER,
        x: pos.x,
        y: pos.y,
        hits: 1000,
        hitsMax: 1000,
        store: { energy: 0 }
    };
    intents.scope.roomObjects[extension._id] = extension;
    intents.scope.bulk.insert(extension);
    return extension;
}

function createRampart(direction, data) {
    const pos = neighbor(direction);
    const rampart = _.merge({
        _id: common.generateId(),
        type: 'rampart',
        room: 'E2S7',
        user: OWNER,
        x: pos.x,
        y: pos.y,
        hits: 1000,
        hitsMax: 1000,
        isPublic: false
    }, data);
    intents.scope.roomObjects[rampart._id] = rampart;
    intents.scope.bulk.insert(rampart);
    return rampart;
}

function createConstructionSite(direction, data) {
    const pos = neighbor(direction);
    const site = _.merge({
        _id: common.generateId(),
        type: 'constructionSite',
        structureType: 'extension',
        room: 'E2S7',
        user: OWNER,
        x: pos.x,
        y: pos.y,
        progress: 0,
        progressTotal: 3000
    }, data);
    intents.scope.roomObjects[site._id] = site;
    intents.scope.bulk.insert(site);
    return site;
}

describe('_born-creep', () => {
    let scope, spawn, spawningCreep;

    beforeEach(() => {
        scope = intents.scope;
        intents.reset();
        scope.gameTime = 100;
        scope.roomTerrain = roomsEnv.terrain.E2S7;
        scope.eventLog = [];
        scope.stats = { inc() {} };
        scope.roomController = {
            type: 'controller',
            user: OWNER,
            level: 8,
            x: 20,
            y: 20,
            safeMode: 0
        };

        spawn = spawnsEnv.createSpawn({
            x: SPAWN_X,
            y: SPAWN_Y,
            user: OWNER,
            spawning: {
                name: 'newborn',
                needTime: 3,
                spawnTime: 103,
                directions: [1, 2, 3, 4, 5, 6, 7, 8]
            }
        });
        spawningCreep = createSpawningCreep(spawn);
        movement.init(scope.roomObjects, scope.roomTerrain);
    });

    it('spawns onto the first open preferred direction', () => {
        const result = bornCreep(spawn, spawningCreep, scope);

        const expected = neighbor(1);
        assert.strictEqual(result, true);
        assert.strictEqual(spawningCreep.spawning, false);
        assert.strictEqual(spawningCreep.x, expected.x);
        assert.strictEqual(spawningCreep.y, expected.y);
    });

    it('delays birth when friendly creeps block all preferred exits', () => {
        [1, 2, 3, 4, 5, 6, 7, 8].forEach(d => createFriendly(d, { name: 'friend' + d }));
        movement.init(scope.roomObjects, scope.roomTerrain);

        const result = bornCreep(spawn, spawningCreep, scope);

        assert.strictEqual(result, false);
        assert.strictEqual(spawningCreep.spawning, true);
        assert.strictEqual(spawningCreep.x, SPAWN_X);
        assert.strictEqual(spawningCreep.y, SPAWN_Y);
    });

    it('delays birth when hostile creeps block all preferred exits', () => {
        const hostiles = [1, 2, 3, 4, 5, 6, 7, 8].map(d =>
            createHostile(d, { name: 'invader' + d }));
        movement.init(scope.roomObjects, scope.roomTerrain);

        const result = bornCreep(spawn, spawningCreep, scope);

        assert.strictEqual(result, false);
        assert.strictEqual(spawningCreep.spawning, true);
        assert.strictEqual(spawningCreep.x, SPAWN_X);
        assert.strictEqual(spawningCreep.y, SPAWN_Y);
        hostiles.forEach(hostile => {
            assert.strictEqual(scope.roomObjects[hostile._id], hostile);
        });
    });

    it('delays birth when a hostile blocks the preferred direction even if another exit is open', () => {
        spawn.spawning.directions = [1];
        const hostile = createHostile(1);
        movement.init(scope.roomObjects, scope.roomTerrain);

        const result = bornCreep(spawn, spawningCreep, scope);

        assert.strictEqual(result, false);
        assert.strictEqual(spawningCreep.spawning, true);
        assert.strictEqual(scope.roomObjects[hostile._id], hostile);
    });

    it('under safemode ignores hostile creeps and uses the preferred direction', () => {
        scope.roomController.safeMode = scope.gameTime + 5000;
        spawn.spawning.directions = [1];
        const hostile = createHostile(1);
        movement.init(scope.roomObjects, scope.roomTerrain);

        const result = bornCreep(spawn, spawningCreep, scope);

        const expected = neighbor(1);
        assert.strictEqual(result, true);
        assert.strictEqual(spawningCreep.spawning, false);
        assert.strictEqual(spawningCreep.x, expected.x);
        assert.strictEqual(spawningCreep.y, expected.y);
        assert.strictEqual(scope.roomObjects[hostile._id], hostile);
    });

    it('under safemode spawns onto a hostile creep when surrounded', () => {
        scope.roomController.safeMode = scope.gameTime + 5000;
        const hostiles = [1, 2, 3, 4, 5, 6, 7, 8].map(d =>
            createHostile(d, { name: 'invader' + d }));
        movement.init(scope.roomObjects, scope.roomTerrain);

        const result = bornCreep(spawn, spawningCreep, scope);

        const expected = neighbor(1);
        assert.strictEqual(result, true);
        assert.strictEqual(spawningCreep.spawning, false);
        assert.strictEqual(spawningCreep.x, expected.x);
        assert.strictEqual(spawningCreep.y, expected.y);
        hostiles.forEach(hostile => {
            assert.strictEqual(scope.roomObjects[hostile._id], hostile);
        });
    });

    it('under safemode still treats friendly creeps as birth obstacles', () => {
        scope.roomController.safeMode = scope.gameTime + 5000;
        spawn.spawning.directions = [1];
        createFriendly(1);
        movement.init(scope.roomObjects, scope.roomTerrain);

        const result = bornCreep(spawn, spawningCreep, scope);

        assert.strictEqual(result, false);
        assert.strictEqual(spawningCreep.spawning, true);
        assert.strictEqual(spawningCreep.x, SPAWN_X);
        assert.strictEqual(spawningCreep.y, SPAWN_Y);
    });

    it('under safemode still treats structures as birth obstacles', () => {
        scope.roomController.safeMode = scope.gameTime + 5000;
        spawn.spawning.directions = [1];
        createExtension(1);
        movement.init(scope.roomObjects, scope.roomTerrain);

        const result = bornCreep(spawn, spawningCreep, scope);

        assert.strictEqual(result, false);
        assert.strictEqual(spawningCreep.spawning, true);
        assert.strictEqual(spawningCreep.x, SPAWN_X);
        assert.strictEqual(spawningCreep.y, SPAWN_Y);
    });

    it('delays birth when a hostile private rampart blocks the preferred direction', () => {
        spawn.spawning.directions = [1];
        createRampart(1, { user: HOSTILE, isPublic: false });
        movement.init(scope.roomObjects, scope.roomTerrain);

        const result = bornCreep(spawn, spawningCreep, scope);

        assert.strictEqual(result, false);
        assert.strictEqual(spawningCreep.spawning, true);
        assert.strictEqual(spawningCreep.x, SPAWN_X);
        assert.strictEqual(spawningCreep.y, SPAWN_Y);
    });

    it('spawns onto an owned rampart', () => {
        spawn.spawning.directions = [1];
        createRampart(1);
        movement.init(scope.roomObjects, scope.roomTerrain);

        const result = bornCreep(spawn, spawningCreep, scope);

        const expected = neighbor(1);
        assert.strictEqual(result, true);
        assert.strictEqual(spawningCreep.spawning, false);
        assert.strictEqual(spawningCreep.x, expected.x);
        assert.strictEqual(spawningCreep.y, expected.y);
    });

    it('spawns onto a public hostile rampart', () => {
        spawn.spawning.directions = [1];
        createRampart(1, { user: HOSTILE, isPublic: true });
        movement.init(scope.roomObjects, scope.roomTerrain);

        const result = bornCreep(spawn, spawningCreep, scope);

        const expected = neighbor(1);
        assert.strictEqual(result, true);
        assert.strictEqual(spawningCreep.spawning, false);
        assert.strictEqual(spawningCreep.x, expected.x);
        assert.strictEqual(spawningCreep.y, expected.y);
    });

    it('delays birth when an owned unwalkable construction site blocks the preferred direction', () => {
        spawn.spawning.directions = [1];
        createConstructionSite(1);
        movement.init(scope.roomObjects, scope.roomTerrain);

        const result = bornCreep(spawn, spawningCreep, scope);

        assert.strictEqual(result, false);
        assert.strictEqual(spawningCreep.spawning, true);
        assert.strictEqual(spawningCreep.x, SPAWN_X);
        assert.strictEqual(spawningCreep.y, SPAWN_Y);
    });

    it('spawns onto an enemy unwalkable construction site', () => {
        spawn.spawning.directions = [1];
        createConstructionSite(1, { user: HOSTILE });
        movement.init(scope.roomObjects, scope.roomTerrain);

        const result = bornCreep(spawn, spawningCreep, scope);

        const expected = neighbor(1);
        assert.strictEqual(result, true);
        assert.strictEqual(spawningCreep.spawning, false);
        assert.strictEqual(spawningCreep.x, expected.x);
        assert.strictEqual(spawningCreep.y, expected.y);
    });
});
