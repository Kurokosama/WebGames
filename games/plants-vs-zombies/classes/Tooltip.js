// Lightweight global hover tooltip. Any element with a `data-tip` attribute
// shows a label near the cursor on hover. Used for seed cards, plants,
// zombies, and the lawnmower.

export const PLANT_TIPS = {
    peashooter:    'Peashooter — shoots straight down its lane',
    sunflower:     'Sunflower — keeps producing sun',
    wallnut:       'Wall-nut — high-HP shield',
    iceshooter:    'Snow Pea — slows by 30%; stops the Newspaper Boss for 2s',
    doubleshooter: 'Repeater — fires two peas at once',
    cherry:        'Cherry Bomb — 3x3 blast after 0.8s',
    potato:        'Potato Mine — arms in 3s, explodes on contact',
    glue:          'Vinyl God — pierces vinyl, nearly freezes',
    obsidian:      'Obsidian War God — sweeps three lanes',
    pitcher:       'Super Lobber — cabbage, melon and kernel lobbers stacked. Throws a triple shot for 240 damage that bounces along the row until the row is empty; fertilizer adds one giant shot per target for 2400',
    gatling:       'MG Turret — 4-round bursts across three lanes',
    waterdrop:     'Water Drop — one per second, ignores shields',
    corncannon:    'Corn Cannon — auto-tracking continuous bombardment',
    primitivepea:  'Primal Pea — 70 damage plus stun knockback',
    triplepea:     'Threepeater — one pea per lane across three rows',
    nutbowling:    'Nut Bowling — rolls down its lane after 2s',
    cabbagepult:   'Cabbage-pult — lobs a cabbage over obstacles every 0.8s for 40 damage; fertilizer lobs one giant cabbage per target',
    magnetshroom:  'Magnet-shroom — knocks back every zombie every 1.5s, then pulls them to its lane',
    supermg:       'Super MG — 6-round burst every 0.5s; fertilizer permanently adds +1, each click during its 2s ultimate adds +1; auto-spreads 150 rounds every 5 volleys',
    elecmg:        'Super Electric MG Pea — 6 piercing electric rounds every 0.5s (unlimited damage to zombies; 1800 on the boss, climbing to 18000); auto-spreads 150 rounds every 5 volleys and permanently adds +1 to the burst',
    iceshroom:     'Ice-shroom — ice blast every 5s: 2 damage plus a 5s freeze lawn-wide, boss included; fertilizer ice storm makes each blast permanently 1s faster',
    doomshroom:    'Doom-shroom — purple mushroom cloud every 5s for 1800 damage lawn-wide; grows over time and each fertilizer adds permanent +1800 damage plus size',
    sunemperor:    'Sun Emperor Fruit — infinite HP. An empty-handed click costs 500 sun: full heal plus a yellow bowling ball on the tile ahead that rolls out after 3s; each click before it rolls makes the ball bigger. Fertilizer releases a field of smallest-size balls',
    torchwood:     'Torchwood — pea shots passing through turn red for x2 damage; each fertilizer changes rainbow colour and doubles the multiplier: red2, blue4, purple8, orange16, yellow32, green64, cyan128 (cyan is the cap)',
    peabomb:       'Pea Bomb — self-detonates 3s after planting, firing 100 peas in two rings; fertilizer summons pea-shooting plants everywhere, red fertilizer fires cherry shots instead',
    fumeshroom:    'Fume-shroom — sprays purple mist at zombies in the next three tiles (70 each, shields do not block); fertilizer sprays for 3s at 100 damage every 0.3s',
    trophypult:    'Trophy Lobber — lobs a trophy onto the lawn every 5s: 80% gold win cup (click to win instantly), 20% bronze lose cup (click to lose instantly). Check the colour before clicking',
    nukecherry:    'Nuke Cherry — detonates 3s after planting: giant red mushroom cloud plus spreading red smoke; zombies caught take a second small cloud for 1800, and bigger zombies throw more; fertilizer summons exploding plants everywhere',
    squash:        'Squash — targets a zombie ahead or behind within three tiles (or a ducking Newspaper Boss) for 3s, then hops over and smashes it, ignoring armour; 10,000 on the boss; returns to its tile. Fertilizer hops everywhere and smashes 5 random zombies',
    kernelpult:    'Kernel-pult — lobs butter over obstacles every 1.2s: 50 damage plus a 5s stun; fertilizer throws one giant butter per zombie (100 damage), red fertilizer throws red cherries (1500)',
    melonpult:     'Melon-pult — lobs a melon over obstacles every 1.2s for 100 damage; fertilizer becomes a melon sniper firing one giant melon per zombie (700), red fertilizer fires giant red cherries (10,000)',
    house:         'House — plantable anywhere; only the blue lawn takes houses. Fertilizer sends a gift box to a random lawn tile',
    giftbox:       'Gift Box — click it empty-handed to open it into any plant except a house',
    glove:         'Glove — click to pick a plant up (upgrades included), click a tile to drop it; Esc puts it back',
    plantfood:     'Fertilizer — click a plant for a 2s ultimate (x20 fire rate)',
    redfood:       'Red Fertilizer — click a plant to fire small red cherries (1000 each) for 5s, then it recovers',
};

export const ZOMBIE_TIPS = {
    normal:    'Normal Zombie',
    cone:      'Conehead Zombie — cone armor',
    bucket:    'Buckethead Zombie — heavy armor',
    newspaper: 'Newspaper Zombie — goes berserk when the paper is destroyed',
    polevault: 'Polevaulting Zombie — jumps the first plant it meets',
    door:      'Screen Door Zombie — door blocks two hits',
    wanderer:  'Wanderer — a strong zombie that roams freely',
};

export function setupTooltip() {
    if (document.getElementById('game-tooltip')) return;
    const tip = document.createElement('div');
    tip.id = 'game-tooltip';
    tip.className = 'hidden';
    document.body.appendChild(tip);

    let current = null;

    document.addEventListener('mouseover', (e) => {
        const t = e.target.closest('[data-tip]');
        if (!t || t === current) return;
        current = t;
        tip.textContent = t.dataset.tip;
        tip.classList.remove('hidden');
    });
    document.addEventListener('mouseout', (e) => {
        const t = e.target.closest('[data-tip]');
        if (!t) return;
        if (e.relatedTarget && t.contains(e.relatedTarget)) return;
        current = null;
        tip.classList.add('hidden');
    });
    document.addEventListener('mousemove', (e) => {
        if (tip.classList.contains('hidden')) return;
        const pad = 14;
        let x = e.clientX + pad;
        let y = e.clientY + pad;
        const r = tip.getBoundingClientRect();
        if (x + r.width > window.innerWidth)  x = e.clientX - r.width - pad;
        if (y + r.height > window.innerHeight) y = e.clientY - r.height - pad;
        tip.style.left = `${x}px`;
        tip.style.top = `${y}px`;
    });
}
