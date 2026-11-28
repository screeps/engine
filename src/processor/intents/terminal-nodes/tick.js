const C = require('../../../utils').getDriver().constants;

module.exports = function(node, {bulk}) {
    if(node.hits >= C.TERMINAL_NODE_HITS && node.active) {
        return false;
    }

    const hits = Math.min(C.TERMINAL_NODE_HITS, node.hits + C.TERMINAL_NODE_REPAIR_PER_TICK),
        active = node.active || hits == C.TERMINAL_NODE_HITS;
    node.hits = hits;
    node.active = active;
    bulk.update(node, {hits, active});
    return hits < C.TERMINAL_NODE_HITS;
};
