var utils = require('../../../utils'),
    movement = require('../movement');

module.exports = function(spawn, creep, scope) {

    const {roomObjects, roomTerrain, bulk, roomController, gameTime} = scope;

    // in safe mode, the room owner's creeps may step over hostile creeps, so they don't block the exit either
    const safeModeOwner = roomController && roomController.safeMode > gameTime ? roomController.user : false;

    var newX, newY, isOccupied;

    var directions = [1,2,3,4,5,6,7,8];
    if(spawn.spawning && spawn.spawning.directions) {
        directions = spawn.spawning.directions;
    }
    // find the first direction where the creep can spawn
    for (var direction of directions) {
        var [dx,dy] = utils.getOffsetsByDirection(direction);

        newX = spawn.x + dx;
        newY = spawn.y + dy;
        isOccupied = utils.checkObstacleAtXY(newX, newY, spawn, safeModeOwner, roomObjects, roomTerrain) ||
            movement.isTileBusy(newX, newY);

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
