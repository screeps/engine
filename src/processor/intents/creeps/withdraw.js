var _ = require('lodash'),
    utils =  require('../../../utils'),
    driver = utils.getDriver(),
    C = driver.constants;

module.exports = function(object, intent, {roomObjects, bulk, roomController, gameTime, eventLog}) {

    if(!_.contains(C.RESOURCES_ALL, intent.resourceType)) {
        return;
    }

    var emptySpace = object.storeCapacity - utils.calcResources(object);
    var amount = Math.min(intent.amount, emptySpace);

    if(!object || object.spawning || !object.storeCapacity || !(amount > 0)) {
        return;
    }
    if(roomController && roomController.user != object.user && roomController.safeMode > gameTime) {
        return;
    }
    var target = roomObjects[intent.id];
    if(!target || !target.store) {
        return;
    }
    if(object.user != target.user && _.any(roomObjects, i => i.type == C.STRUCTURE_RAMPART && i.user != object.user && !i.isPublic && i.x == target.x && i.y == target.y)) {
        return;
    }
    if(Math.abs(target.x - object.x) > 1 || Math.abs(target.y - object.y) > 1) {
        return;
    }

    if(target.type == 'nuker' || target.type == 'powerBank') {
        return;
    }

    if(target.type == 'terminal') {
        var effect = _.find(target.effects, {power: C.PWR_DISRUPT_TERMINAL});
        if(effect && effect.endTime > gameTime) {
            return;
        }
    }

    var available = target.store[intent.resourceType] || 0;
    if(!(available > 0)) {
        return;
    }
    amount = Math.min(amount, available);

    object.store[intent.resourceType] = (object.store[intent.resourceType]||0) + amount;
    bulk.update(object, {store:{[intent.resourceType]: object.store[intent.resourceType]}});

    target.store[intent.resourceType] -= amount;
    bulk.update(target, {store:{[intent.resourceType]: target.store[intent.resourceType]}});
    if(target.type == 'lab' && intent.resourceType != 'energy' && !target.store[intent.resourceType]) {
        bulk.update(target, {
            storeCapacityResource: {[intent.resourceType]: null},
            storeCapacity: C.LAB_ENERGY_CAPACITY + C.LAB_MINERAL_CAPACITY
        });
    }

    eventLog.push({event: C.EVENT_TRANSFER, objectId: target._id, data: {targetId: object._id, resourceType: intent.resourceType, amount}});

};
