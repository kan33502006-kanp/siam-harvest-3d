
/* ==========================================
   SIAM HARVEST 3D
   Authentic Thai Farm - HUD Icon Library
   Version: 1.0.0
   ========================================== */

export const HUD_ICON_VERSION = '1.0.0';

const ICONS = Object.freeze({

    farming: `
        <path d="M32 59V8M32 45L14 24M32 35L49 14"
              stroke="#829d48" stroke-width="4"
              fill="none"/>
        <g fill="#e8c477" stroke="#ac8039"
           stroke-width="1.2">
            <ellipse cx="24" cy="15" rx="5" ry="9"
                     transform="rotate(-35 24 15)"/>
            <ellipse cx="20" cy="27" rx="5" ry="9"
                     transform="rotate(-35 20 27)"/>
            <ellipse cx="18" cy="39" rx="5" ry="9"
                     transform="rotate(-35 18 39)"/>
            <ellipse cx="40" cy="12" rx="5" ry="9"
                     transform="rotate(35 40 12)"/>
            <ellipse cx="44" cy="24" rx="5" ry="9"
                     transform="rotate(35 44 24)"/>
            <ellipse cx="46" cy="36" rx="5" ry="9"
                     transform="rotate(35 46 36)"/>
        </g>
        <path d="M32 55Q10 52 8 41Q24 39 32 55"
              fill="#86a94e"/>
        <path d="M32 58Q51 51 55 42Q39 41 32 58"
              fill="#5e883b"/>
    `,

    inventory: `
        <path d="M13 28Q32 -5 51 28"
              stroke="#b98d53" stroke-width="6"
              fill="none"/>
        <path d="M7 26H57L49 56H15Z"
              fill="#c49a60"
              stroke="#e7c58b" stroke-width="2"/>
        <g stroke="#805a33" stroke-width="2">
            <path d="M16 28L20 54M27 28L28 54
                     M38 28L36 54M49 28L44 54"/>
            <path d="M10 34H54M12 41H52M14 48H50"/>
        </g>
        <rect x="6" y="24" width="52" height="7"
              rx="3" fill="#e0b77b"/>
    `,

    building: `
        <path d="M16 42V59M48 42V59"
              stroke="#725035" stroke-width="5"/>
        <rect x="12" y="28" width="40" height="23"
              fill="#c99b61"/>
        <path d="M4 32L32 5L60 32L53 35
                 L32 16L11 35Z"
              fill="#b9653d"
              stroke="#e6b977" stroke-width="2"/>
        <path d="M10 29L32 10L54 29"
              stroke="#f1ce8c" stroke-width="2"
              fill="none"/>
        <rect x="27" y="33" width="10" height="18"
              fill="#6d482a"/>
        <rect x="16" y="34" width="7" height="8"
              fill="#805c37"/>
        <rect x="41" y="34" width="7" height="8"
              fill="#805c37"/>
    `,

    market: `
        <rect x="12" y="25" width="40" height="31"
              rx="3" fill="#b98b50"/>
        <path d="M7 26L15 8H49L57 26Z"
              fill="#ead099"/>
        <path d="M15 8L11 26M29 8V26M43 8L49 26"
              stroke="#b3613d" stroke-width="7"/>
        <rect x="19" y="32" width="26" height="15"
              fill="#63472e"/>
        <rect x="8" y="25" width="48" height="5"
              rx="2" fill="#e4c18a"/>
        <circle cx="26" cy="40" r="5"
                fill="#d4a33f"/>
        <circle cx="37" cy="40" r="5"
                fill="#83a54c"/>
    `,

    map: `
        <path d="M6 13L23 6L41 14L58 7
                 V51L41 58L23 50L6 57Z"
              fill="#dbc58e"
              stroke="#f5dda6" stroke-width="2"/>
        <path d="M23 6V50M41 14V58"
              stroke="#a38b5c" stroke-width="2"/>
        <path d="M6 38Q20 18 33 35T58 25"
              stroke="#5b9ca2" stroke-width="6"
              fill="none"/>
        <path d="M32 12C21 12 21 25 32 35
                 C43 25 43 12 32 12Z"
              fill="#ae5439"/>
        <circle cx="32" cy="21" r="4"
                fill="#ffe1a0"/>
    `,

    quests: `
        <rect x="12" y="9" width="40" height="46"
              rx="4" fill="#e2c58e"/>
        <rect x="8" y="5" width="48" height="8"
              rx="4" fill="#b68a51"/>
        <rect x="8" y="51" width="48" height="8"
              rx="4" fill="#b68a51"/>
        <g stroke="#8b663d" stroke-width="3">
            <path d="M26 23H44M26 34H44M26 45H44"/>
        </g>
        <g stroke="#60863e" stroke-width="3"
           fill="none">
            <path d="M17 21L20 24L24 18"/>
            <path d="M17 32L20 35L24 29"/>
            <path d="M17 43L20 46L24 40"/>
        </g>
    `,

    friends: `
        <path d="M4 57Q4 35 20 35Q36 35 36 57"
              fill="#789b50"/>
        <path d="M28 57Q28 35 44 35Q60 35 60 57"
              fill="#b48648"/>
        <circle cx="20" cy="23" r="11"
                fill="#e1b27b"/>
        <circle cx="44" cy="23" r="11"
                fill="#d4a373"/>
        <path d="M7 19L20 5L33 19Z"
              fill="#d4b477"
              stroke="#f1d99e" stroke-width="2"/>
        <path d="M31 19L44 5L57 19Z"
              fill="#d4b477"
              stroke="#f1d99e" stroke-width="2"/>
    `,

    settings: `
        <g fill="#c6a36c" stroke="#f2d398"
           stroke-width="1.5">
            <circle cx="32" cy="32" r="23"/>
            <rect x="26" y="2" width="12" height="15"
                  rx="2"/>
            <rect x="26" y="47" width="12" height="15"
                  rx="2"/>
            <rect x="2" y="26" width="15" height="12"
                  rx="2"/>
            <rect x="47" y="26" width="15" height="12"
                  rx="2"/>
            <rect x="26" y="2" width="12" height="15"
                  rx="2" transform="rotate(45 32 32)"/>
            <rect x="26" y="47" width="12" height="15"
                  rx="2" transform="rotate(45 32 32)"/>
            <rect x="2" y="26" width="15" height="12"
                  rx="2" transform="rotate(45 32 32)"/>
            <rect x="47" y="26" width="15" height="12"
                  rx="2" transform="rotate(45 32 32)"/>
        </g>
        <circle cx="32" cy="32" r="12"
                fill="#62452c"
                stroke="#e8c58c" stroke-width="3"/>
    `,

    camera: `
        <rect x="6" y="17" width="52" height="37"
              rx="7" fill="#c4a06a"
              stroke="#f0d29a" stroke-width="2"/>
        <rect x="18" y="10" width="19" height="10"
              rx="3" fill="#ad8752"/>
        <circle cx="32" cy="35" r="15"
                fill="#3c413b"
                stroke="#e1bd80" stroke-width="3"/>
        <circle cx="32" cy="35" r="10"
                fill="#628c93"/>
        <circle cx="28" cy="30" r="4"
                fill="#c3e2df"/>
        <rect x="45" y="22" width="7" height="5"
              rx="2" fill="#fff0b5"/>
    `,

    coins: `
        <circle cx="32" cy="32" r="28"
                fill="#9d6821"/>
        <circle cx="30" cy="30" r="26"
                fill="#d9a53c"
                stroke="#ffe6a0" stroke-width="3"/>
        <circle cx="30" cy="30" r="20"
                fill="#e6b94f"
                stroke="#b77c25" stroke-width="2"/>
        <path d="M30 14V46
                 M21 22Q30 15 39 22
                 M21 38Q30 45 39 38"
              fill="none"
              stroke="#9f6a20" stroke-width="4"
              stroke-linecap="round"/>
        <path d="M12 23Q17 12 27 10"
              stroke="#fff1b6" stroke-width="3"
              fill="none" stroke-linecap="round"/>
    `,

    gems: `
        <path d="M5 22L19 6H45L59 22L32 59Z"
              fill="#48b6d0"
              stroke="#b7f0fa" stroke-width="2"/>
        <path d="M5 22H59L32 59Z"
              fill="#258bb0"/>
        <path d="M19 6L22 22L32 59L42 22L45 6"
              fill="#70d5e7"/>
        <path d="M5 22H59M19 6L22 22L32 59
                 L42 22L45 6"
              fill="none"
              stroke="#c3f5fc" stroke-width="1.5"/>
        <path d="M19 6H45L32 22Z"
              fill="#a6edf5"/>
    `

});

export function getHUDIconNames() {

    return Object.freeze(
        Object.keys(ICONS)
    );
}

export function hasHUDIcon(name) {

    return typeof name === 'string' &&
        Object.prototype.hasOwnProperty.call(
            ICONS,
            name
        );
}

export function createHUDIcon(name) {

    if (!hasHUDIcon(name)) {

        throw new Error(
            'UNKNOWN_HUD_ICON'
        );
    }

    const svg = document.createElementNS(
        'http://www.w3.org/2000/svg',
        'svg'
    );

    svg.setAttribute(
        'viewBox',
        '0 0 64 64'
    );

    svg.setAttribute(
        'class',
        'sh-art-icon'
    );

    svg.setAttribute(
        'aria-hidden',
        'true'
    );

    svg.setAttribute(
        'focusable',
        'false'
    );

    svg.dataset.icon = name;

    // Only predefined internal SVG artwork.
    // No user-provided HTML is accepted.

    svg.innerHTML = ICONS[name];

    return svg;
}
