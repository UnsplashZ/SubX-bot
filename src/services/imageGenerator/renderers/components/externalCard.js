'use strict'

const { escapeHtml, formatDuration, formatPubTime } = require('../../core/formatters')
const { renderExternalRichText } = require('./richtext')
const ICONS = require('../icons')

function renderCardText(text, emojiContext) {
    const normalized = String(text)
        .replace(/[ \t]+(?=\r?\n)/g, '')
        .replace(/(?:\r?\n[ \t]*){3,}/g, '\n\n')
    return renderExternalRichText(normalized, emojiContext)
}

function renderExternalHeader(info, emojiContext, count = '') {
    const author = info.author || {}
    const signature = author.signature?.replace(/\s+/g, ' ')
    const meta = [formatPubTime(info.pubdate), count].filter(Boolean).join(' · ')
    return `<div class="header" data-layout-key="header">
        <div class="header-left">
            <div class="avatar-wrapper avatar-wrapper--no-frame" data-layout-key="avatar">
                <img class="avatar no-frame" src="${escapeHtml(author.face)}" onerror="this.style.display='none'">
            </div>
            <div class="user-info">
                <span class="user-name" data-layout-key="authorName">${escapeHtml(author.name || 'Unknown')}</span>
                ${signature ? `<span class="user-signature">${renderExternalRichText(signature, emojiContext)}</span>` : ''}
                <span class="pub-time" data-layout-key="pubTime">${escapeHtml(meta)}</span>
            </div>
        </div>
    </div>
    ${info.title ? `<div class="title" data-layout-key="title">${renderCardText(info.title, emojiContext)}</div>` : ''}`
}

function renderExternalVideo(info, duration, emojiContext) {
    const coverUrl = escapeHtml(info.cover)
    const durationChip = duration > 0
        ? `<div class="cover-bottom-right"><span class="cover-meta-chip">${formatDuration(duration)}</span></div>`
        : ''
    return `
        <div class="cover-container external" data-layout-key="cover">
            <img class="cover-backdrop" src="${coverUrl}" aria-hidden="true" onerror="this.style.display='none'" />
            <img class="cover video" src="${coverUrl}" />
            <div class="cover-scrim"></div>
            ${durationChip}
        </div>
        <div class="content" data-layout-key="content">
            ${renderExternalHeader(info, emojiContext)}
        </div>
    `
}

function renderNoteGrid(images, live) {
    if (!images.length) return ''
    const shown = images.slice(0, 4)
    const columns = shown.length === 4 ? 2 : shown.length
    const remaining = images.length - shown.length
    const liveBadge = live ? `<span class="live-photo-badge">${ICONS.livePhoto}<span>LIVE</span></span>` : ''
    return `<div class="note-image-grid cols-${columns}">
        ${shown.map((url, index) => `<div class="note-thumb-item">
            <img class="note-thumb${live ? ' live-photo' : ''}" src="${escapeHtml(url)}" />
            ${liveBadge}
            ${remaining > 0 && index === shown.length - 1 ? `<div class="note-more">+${remaining}</div>` : ''}
        </div>`).join('')}
    </div>`
}

function renderExternalNote(info, emojiContext, { images, live = false, desc }) {
    const count = images.length ? `${images.length} ${live ? '组' : '张'}` : ''
    return `<div class="content" data-layout-key="content">
        ${renderExternalHeader(info, emojiContext, count)}
        ${desc ? `<div class="text-content xhs-desc">${renderCardText(desc, emojiContext)}</div>` : ''}
        ${renderNoteGrid(images, live)}
    </div>`
}

module.exports = { renderExternalVideo, renderExternalNote }
