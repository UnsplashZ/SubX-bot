function icon(shapes) {
    return `<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes}</svg>`
}

const play = icon('<circle cx="12" cy="12" r="9.5"/><path d="M10 8.5v7l5.5-3.5z" fill="currentColor" stroke="none"/>')
const star = 'M12 2.5l3 6 6.6 1-4.8 4.6 1.1 6.6-5.9-3.1-5.9 3.1 1.1-6.6-4.8-4.6 6.6-1z'

module.exports = {
    view: play,
    play,
    danmaku: icon('<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M6 10h4m4 0h4M6 14h2m4 0h6"/>'),
    like: icon('<path d="M7 10l4-7a2 2 0 0 1 3 2l-.7 4H19a2 2 0 0 1 2 2.4l-1.6 7.5A2.5 2.5 0 0 1 17 21H7zm0 0H3v11h4"/>'),
    coin: icon('<circle cx="12" cy="12" r="9.5"/><path d="M9 7.5l3 3 3-3M9 11h6m-6 3h6m-3-3v6"/>'),
    favorite: icon(`<path d="${star}"/>`),
    starFill: icon(`<path d="${star}" fill="currentColor"/>`),
    comment: icon('<path d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H8l-5 4V6a2 2 0 0 1 2-2z"/>'),
    share: icon('<path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M12 15V3m-4 4 4-4 4 4"/>'),
    heart: icon('<path d="M12 21C10 19 2 14 2 8.5A5.5 5.5 0 0 1 12 5a5.5 5.5 0 0 1 10 3.5C22 14 14 19 12 21Z"/>'),
    fire: icon('<path d="M12 22a8 8 0 0 1-8-8c0-3 1-5 3-7 0 2 1 3 2 4 3-3 3-6 2-9 5 2 9 7 9 12a8 8 0 0 1-8 8z"/>'),
    tag: icon('<path d="M3 3h9l9 9-9 9-9-9z"/><circle cx="8" cy="8" r="1"/>'),
    video: icon('<rect x="2" y="6" width="14" height="12" rx="3"/><path d="M16 10l6-3v10l-6-3"/>'),
    dynamic: icon('<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 9h10M7 13h7M7 16h4"/>'),
    article: icon('<path d="M5 3h14v18H5zM9 8h6m-6 4h6m-6 4h4"/>'),
    live: icon('<circle cx="12" cy="12" r="2"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4m8.4 0a6 6 0 0 0 0-8.4M5 5a10 10 0 0 0 0 14m14 0a10 10 0 0 0 0-14"/>'),
    bangumi: icon('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4m10 0h4M3 15h4m10 0h4M7 12h10"/>'),
    movie: icon('<path d="M3 11h18v10H3zm0 0L2 7l18-4 1 4zM8 6l3 3m3-4 3 3"/>'),
    user: icon('<circle cx="12" cy="8" r="4.5"/><path d="M4 21a8 6 0 0 1 16 0"/>'),
    biliTv: icon('<rect x="2.5" y="6.5" width="19" height="14" rx="3.5"/><path d="M7 3l3.5 3.5M17 3l-3.5 3.5M8 12v3m8-3v3"/>'),
    douyin: icon('<path d="M12 3h3.5a5.5 5.5 0 0 0 5.5 5.5V12a9 9 0 0 1-5.5-1.9V15a6 6 0 1 1-7-5.9v3.6A2.5 2.5 0 1 0 12 15z"/>'),
    xiaohongshu: icon('<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M8.5 3.5v17M12.5 9h4m-4 4h3"/>'),
    livePhoto: icon('<circle cx="12" cy="12" r="10" stroke-dasharray=".45 3.04"/><circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="3"/>'),
    charging: icon('<path d="M14 2 4 14h7l-1 8 10-12h-7z" fill="currentColor"/>'),
    collection: icon('<path d="M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5"/>'),
    audio: icon('<path d="M10 17.5V5.5l11-2v12"/><ellipse cx="6.5" cy="17.5" rx="3.5" ry="3"/><ellipse cx="17.5" cy="15.5" rx="3.5" ry="3"/>'),
    topic: icon('<path d="M10 3 6 21m12-18-4 18M4 8h17M3 16h17"/>'),
    book: icon('<path d="M12 6C9 4 6 4 2 4v15c4 0 7 0 10 2 3-2 6-2 10-2V4c-4 0-7 0-10 2v15"/>'),
    note: icon('<path d="M20 13v8H3V4h8M9 15l1-4 9-9 3 3-9 9z"/>'),
    course: icon('<path d="M2 9l10-5 10 5-10 5zM6 11v6q6 5 12 0v-6m4-2v7"/>'),
    link: icon('<path d="M9 15l6-6m-5 0 5-5a4 4 0 0 1 6 6l-5 5m-2 0-5 5a4 4 0 0 1-6-6l5-5"/>'),
    miniapp: icon('<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/><circle cx="17.5" cy="6.5" r="3.5"/>')
}
