const driver = require('../../../utils').getDriver(),
    C = driver.constants;

module.exports = function(roomId, {roomObjects, roomTerrain, bulk}) {
    const {findNodePosition, getBlockerPositions} = driver.terminalNodes,
        position = findNodePosition(roomTerrain, getBlockerPositions(roomObjects));
    if(position) {
        bulk.insert({
            type: C.STRUCTURE_TERMINAL_NODE,
            room: roomId,
            x: position.x,
            y: position.y,
            hits: C.TERMINAL_NODE_REPAIR_PER_TICK,
            hitsMax: C.TERMINAL_NODE_HITS,
            active: false
        });
    }
};
