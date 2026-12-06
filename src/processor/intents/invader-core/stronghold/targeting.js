const _ = require('lodash'),
    utils = require('../../../../utils'),
    driver = utils.getDriver(),
    C = driver.constants;

const ESTIMATE_NOISE = 0.15;
const MASS_ATTACK_TARGETS = 3;

const pickRandom = list => list[Math.floor(Math.random() * list.length)];

const isMelee = creep => _.some(creep.body, {type: C.ATTACK});
const isRanger = creep => _.some(creep.body, {type: C.RANGED_ATTACK});

const isDangerous = function(object) {
    if(object.type == 'powerCreep') {
        const power = object.powers && object.powers[C.PWR_DISRUPT_TOWER];
        return !!(power && power.level > 0);
    }
    return _.some(object.body, part => part.hits > 0 && (
        part.type == C.ATTACK || part.type == C.RANGED_ATTACK || part.type == C.WORK || part.type == C.HEAL));
};

const towerDamage = function(tower, target, gameTime) {
    let r = utils.dist(target, tower);
    let amount = C.TOWER_POWER_ATTACK;
    if(r > C.TOWER_OPTIMAL_RANGE) {
        if(r > C.TOWER_FALLOFF_RANGE) {
            r = C.TOWER_FALLOFF_RANGE;
        }
        amount -= amount * C.TOWER_FALLOFF * (r - C.TOWER_OPTIMAL_RANGE) / (C.TOWER_FALLOFF_RANGE - C.TOWER_OPTIMAL_RANGE);
    }
    [C.PWR_OPERATE_TOWER, C.PWR_DISRUPT_TOWER].forEach(power => {
        const effect = _.find(tower.effects, {power});
        if(effect && effect.endTime > gameTime) {
            amount *= C.POWER_INFO[power].effect[effect.level-1];
        }
    });
    return Math.floor(amount);
};

const volleyDamage = function(target, towers, defenders, gameTime) {
    const damage = _.sum(towers, tower => towerDamage(tower, target, gameTime));
    return damage + _.sum(defenders, defender => {
        const r = utils.dist(defender, target);
        let d = 0;
        if(r <= 3 && isRanger(defender)) {
            d += utils.calcBodyEffectiveness(defender.body, C.RANGED_ATTACK, 'rangedAttack', C.RANGED_ATTACK_POWER);
        }
        if(r <= 1 && isMelee(defender)) {
            d += utils.calcBodyEffectiveness(defender.body, C.ATTACK, 'attack', C.ATTACK_POWER);
        }
        return d;
    });
};

const maxHeal = function(target, hostiles) {
    return _.sum(hostiles, healer => {
        if(healer.type != 'creep' || utils.dist(healer, target) > 1) {
            return 0;
        }
        return utils.calcBodyEffectiveness(healer.body, C.HEAL, 'heal', C.HEAL_POWER);
    });
};

const classify = function(targets, towers, defenders, gameTime) {
    const tiers = [[], [], []];
    for(const target of targets) {
        const noise = 1 + (2 * Math.random() - 1) * ESTIMATE_NOISE;
        const volley = volleyDamage(target, towers, defenders, gameTime) * noise;
        const damage = target.body ? utils.calcBodyDamage(target.body, volley) : volley;
        if(damage - maxHeal(target, targets) >= target.hits) {
            tiers[0].push(target);
        } else if(damage >= target.hits) {
            tiers[1].push(target);
        } else {
            tiers[2].push(target);
        }
    }
    return tiers;
};

const meleeAttack = (intents, creep, target) =>
    intents.set(creep._id, 'attack', {id: target._id, x: target.x, y: target.y});

const rangedAttack = function(intents, creep, target) {
    if(utils.dist(creep, target) <= 1) {
        intents.set(creep._id, 'rangedMassAttack', {});
    } else {
        intents.set(creep._id, 'rangedAttack', {id: target._id});
    }
};

const focusTarget = function(intents, target, towers, defenders, targets) {
    for(const tower of towers) {
        intents.set(tower._id, 'attack', {id: target._id});
    }
    for(const defender of defenders) {
        if(isMelee(defender)) {
            const meleeTarget = utils.dist(defender, target) <= 1 ? target :
                _.find(targets, t => utils.dist(defender, t) <= 1);
            if(meleeTarget) {
                meleeAttack(intents, defender, meleeTarget);
            }
        }
        if(isRanger(defender)) {
            let rangedTarget = target;
            if(utils.dist(defender, target) > 3) {
                const inRange = _.filter(targets, t => utils.dist(defender, t) <= 3);
                rangedTarget = inRange.length ? _.min(inRange, t => utils.dist(defender, t)) : null;
            }
            if(rangedTarget) {
                rangedAttack(intents, defender, rangedTarget);
            }
        }
    }
};

const spreadDamage = function(intents, towers, defenders, targets) {
    for(const tower of towers) {
        intents.set(tower._id, 'attack', {id: pickRandom(targets)._id});
    }
    for(const defender of defenders) {
        if(isMelee(defender)) {
            const adjacent = _.filter(targets, t => utils.dist(defender, t) <= 1);
            if(adjacent.length) {
                meleeAttack(intents, defender, pickRandom(adjacent));
            }
        }
        if(isRanger(defender)) {
            const inRange = _.filter(targets, t => utils.dist(defender, t) <= 3);
            if(inRange.length >= MASS_ATTACK_TARGETS) {
                intents.set(defender._id, 'rangedMassAttack', {});
            } else if(inRange.length) {
                rangedAttack(intents, defender, pickRandom(inRange));
            }
        }
    }
};

const focus = function(context) {
    const {intents, defenders, towers, gameTime} = context;

    const targets = _.filter(context.hostiles, isDangerous);
    if(!targets.length) {
        return false;
    }

    const activeTowers = _.filter(towers, t => t.store.energy >= C.TOWER_ENERGY_COST);
    const tiers = classify(targets, activeTowers, defenders, gameTime);
    const killable = _.find([tiers[0], tiers[1]], tier => tier.length);

    if(killable) {
        focusTarget(intents, pickRandom(killable), activeTowers, defenders, targets);
    } else {
        spreadDamage(intents, activeTowers, defenders, targets);
    }

    return true;
};

module.exports = {isDangerous, classify, focus};
