var _ = require('lodash'),
    utils = require('../../../utils'),
    driver = utils.getDriver(),
    C = driver.constants,
    movement = require('../movement');

module.exports = function(spawn, creep, scope) {

    const {roomObjects, roomTerrain, bulk, roomController, gameTime} = scope;

    // in safe mode, the room owner's creeps may step over hostile creeps, so they don't block the exit either
    const safeModeOwner = roomController && roomController.safeMode > gameTime && roomController.user == spawn.user;

    var newX, newY, isOccupied;
    var checkObstacleFn = (i) => (i.x == newX && i.y == newY) && (
        (_.contains(C.OBSTACLE_OBJECT_TYPES, i.type) &&                                         // just unwalkable
            !(safeModeOwner && (i.type == 'creep' || i.type == 'powerCreep') && i.user != spawn.user)) ||
        (i.type == 'constructionSite' && _.contains(C.OBSTACLE_OBJECT_TYPES, i.structureType))  // unwalkable site
    );

    var directions = [1,2,3,4,5,6,7,8];
    if(spawn.spawning && spawn.spawning.directions) {
        directions = spawn.spawning.directions;
    }
    // find the first direction where the creep can spawn
    for (var direction of directions) {
        var [dx,dy] = utils.getOffsetsByDirection(direction);

        newX = spawn.x + dx;
        newY = spawn.y + dy;
        isOccupied = _.any(roomObjects, checkObstacleFn) ||
            movement.isTileBusy(newX, newY) ||
            (utils.checkTerrain(roomTerrain, newX, newY, C.TERRAIN_MASK_WALL) && !_.any(roomObjects, {type: 'road', x: newX, y: newY}));

        if (!isOccupied) {
            break;
        }
    }

    // if we found a place to spawn, do so
    if(!isOccupied) {
        bulk.update(creep, {
            x: newX,
            y: newY,
            spawning: false
        });
        return true;
    }

    return false;
};
