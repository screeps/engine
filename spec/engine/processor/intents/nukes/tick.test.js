const {test} = require('node:test'),
    assert = require('node:assert/strict'),
    tickNuke = require('../../../../../src/processor/intents/nukes/tick'),
    processPower = require('../../../../../src/processor/global-intents/power'),
    {constants: C} = require('../../../../helpers/driver-fixture');

for(const nukeLands of [true, false]) {
    test(nukeLands ? 'Nuke kills a power creep without leaving a tombstone' :
        'A power creep killed by ordinary damage leaves a tombstone', () => {
        const gameTime = 100,
            nuke = {_id: 'nuke', type: 'nuke', x: 25, y: 25, landTime: gameTime + 1},
            creep = {
                _id: 'operator', type: 'powerCreep', x: 10, y: 10, room: 'W1N1',
                hits: nukeLands ? 1000 : 0, ageTime: gameTime + 100, store: {ops: 10}
            },
            roomObjects = {nuke, operator: creep},
            inserted = [],
            removed = [],
            accountUpdates = [],
            bulkObjects = {
                update: (object, data) => Object.assign(object, data),
                insert: object => inserted.push(object),
                remove: id => removed.push(id)
            };

        if(nukeLands) {
            tickNuke(nuke, {gameTime, roomObjects, roomInfo: {}, bulk: bulkObjects});
        }

        const before = Date.now();
        processPower({
            gameTime,
            roomObjectsByType: {powerCreep: [structuredClone(creep)]},
            bulkObjects,
            bulkUsersPowerCreeps: {update: (id, data) => accountUpdates.push({id, ...data})}
        });

        assert.deepEqual(removed, [creep._id]);
        assert.equal(accountUpdates.length, 1);
        assert.equal(accountUpdates[0].id, creep._id);
        assert.equal(accountUpdates[0].shard, null);
        assert.ok(accountUpdates[0].spawnCooldownTime >= before + C.POWER_CREEP_SPAWN_COOLDOWN);
        assert.ok(accountUpdates[0].spawnCooldownTime <= Date.now() + C.POWER_CREEP_SPAWN_COOLDOWN);
        assert.deepEqual(inserted.map(({type, store}) => ({type, store})),
            nukeLands ? [] : [{type: 'tombstone', store: {ops: 10}}]);
    });
}
