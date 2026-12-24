// Terminal connectivity: rooms whose active terminal nodes are joined across shared sides
// form components. The main loop and each runner build a grid for the tick before room processing.
//
// The grid and connectivity checks also run inside the player sandbox.

const ROOM_NAME = /^([WE])(\d+)([NS])(\d+)$/;

/**
 * @param {string} roomName
 * @returns {{x: number, y: number}|null} World coordinates, or null for a malformed name.
 */
function parseRoomName(roomName) {
    if(typeof roomName != 'string') {
        return null;
    }
    const match = ROOM_NAME.exec(roomName);
    if(!match) {
        return null;
    }
    let x = +match[2], y = +match[4];
    if(match[1] == 'W') {
        x = -x - 1;
    }
    if(match[3] == 'N') {
        y = -y - 1;
    }
    return {x, y};
}

function cellIndex(grid, x, y) {
    const cx = x - grid.x, cy = y - grid.y;
    if(cx < 0 || cy < 0 || cx >= grid.width || cy >= grid.height) {
        return -1;
    }
    return cy * grid.width + cx;
}

/**
 * Labels the components of active nodes joined across shared sides.
 * @param {string[]} activeNodeRooms Names of the rooms with an active node.
 * @param {{x: number, y: number, width: number, height: number}|null} bounds Shard boundary,
 *     the rectangle spanned by the world rooms.
 * @returns {{x: number, y: number, width: number, height: number, ids: Uint32Array,
 *     components: number}} Component IDs by cell, row by row; 0 marks a cell without an active node.
 */
function buildGrid(activeNodeRooms, bounds) {
    bounds = bounds || {x: 0, y: 0, width: 0, height: 0};
    const grid = {
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
        components: 0
    };
    const size = grid.width * grid.height;
    grid.ids = new Uint32Array(size);

    const active = new Uint8Array(size);
    for(const roomName of activeNodeRooms) {
        const pos = parseRoomName(roomName);
        const index = pos ? cellIndex(grid, pos.x, pos.y) : -1;
        if(index >= 0) {
            active[index] = 1;
        }
    }

    const stack = [];
    for(let start = 0; start < size; start++) {
        if(!active[start] || grid.ids[start]) {
            continue;
        }
        const id = ++grid.components;
        grid.ids[start] = id;
        stack.push(start);
        while(stack.length) {
            const index = stack.pop(),
                cx = index % grid.width;
            const neighbors = [
                cx > 0 ? index - 1 : -1,
                cx < grid.width - 1 ? index + 1 : -1,
                index - grid.width,
                index + grid.width
            ];
            for(const next of neighbors) {
                if(next >= 0 && next < size && active[next] && !grid.ids[next]) {
                    grid.ids[next] = id;
                    stack.push(next);
                }
            }
        }
    }
    return grid;
}

/**
 * Packs the active nodes of a grid for the world map, one bit per cell: cell i is
 * (bytes[i >> 3] >> (i & 7)) & 1.
 * @param {{ids: Uint32Array}} grid Component grid.
 * @returns {Uint8Array}
 */
function packActive(grid) {
    const bytes = new Uint8Array(Math.ceil(grid.ids.length / 8));
    for(let i = 0; i < grid.ids.length; i++) {
        if(grid.ids[i]) {
            bytes[i >> 3] |= 1 << (i & 7);
        }
    }
    return bytes;
}

function endpoint(grid, roomName) {
    const pos = parseRoomName(roomName);
    if(!pos || !grid || cellIndex(grid, pos.x, pos.y) < 0) {
        return null;
    }
    return pos;
}

/**
 * @returns {number[]|null} Component IDs of the active nodes in the four rooms sharing
 *     a side with the room, or null when the room name is malformed or outside the shard boundary.
 */
function neighborComponents(grid, roomName) {
    const pos = endpoint(grid, roomName);
    if(!pos) {
        return null;
    }
    const result = [];
    for(const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
        const index = cellIndex(grid, pos.x + dx, pos.y + dy),
            id = index >= 0 ? grid.ids[index] : 0;
        if(id && result.indexOf(id) == -1) {
            result.push(id);
        }
    }
    return result;
}

/**
 * Creates a predicate telling whether rooms are connected to the origin room.
 * Use it to check many rooms against one origin.
 * @param grid Component grid of the tick, or null when unavailable.
 * @param {string} origin Room name.
 * @returns {function(string): boolean}
 */
function connectionsFrom(grid, origin) {
    const from = endpoint(grid, origin);
    if(!from) {
        return () => false;
    }
    const fromIds = neighborComponents(grid, origin);
    return roomName => {
        const to = endpoint(grid, roomName);
        if(!to) {
            return false;
        }
        if(Math.abs(to.x - from.x) + Math.abs(to.y - from.y) <= 1) {
            return true;
        }
        if(!fromIds.length) {
            return false;
        }
        const toIds = neighborComponents(grid, roomName);
        for(const id of toIds) {
            if(fromIds.indexOf(id) != -1) {
                return true;
            }
        }
        return false;
    };
}

/**
 * Whether two rooms have a terminal connection in the tick of the grid: they are the same
 * room, share a side, or each shares a side with a room whose active node belongs to the
 * same component. Malformed names and rooms outside the shard boundary are never connected.
 * @param grid Component grid of the tick, or null when unavailable.
 * @param {string} roomName1
 * @param {string} roomName2
 * @returns {boolean}
 */
function isConnected(grid, roomName1, roomName2) {
    return connectionsFrom(grid, roomName1)(roomName2);
}

module.exports = {
    parseRoomName,
    buildGrid,
    packActive,
    neighborComponents,
    connectionsFrom,
    isConnected
};
