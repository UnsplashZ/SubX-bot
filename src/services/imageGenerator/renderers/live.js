const { escapeHtml } = require('../core/formatters');
const { parseRichText } = require('./components/richtext');
const { resolvePlainTextContent } = require('./components/contentNodes');
const ICONS = require('./icons');

/**
 * 渲染直播间内容
 * @param {Object} data - 直播间数据
 * @param {Object|null} emojiContext - 当前卡片表情渲染上下文
 * @returns {String} HTML 字符串
 */
function renderLiveContent(data, emojiContext = null) {
    const info = data.data;
    const roomInfo = info.room_info || {};
    const anchorInfo = info.anchor_info || {};
    const watched = info.watched_show || {};
    const resolvedTitle = resolvePlainTextContent(roomInfo.title)
    const resolvedParentArea = resolvePlainTextContent(roomInfo.parent_area_name)
    const resolvedArea = resolvePlainTextContent(roomInfo.area_name)

    const isLive = roomInfo.live_status === 1;
    const areas = [resolvedParentArea, resolvedArea]
        .filter(area => area.text)
        .map(area => parseRichText(area.richTextNodes, area.text, emojiContext))
        .join(' · ')
    const popularity = watched.text_large || watched.num

    return `
        <div class="cover-container" data-layout-key="cover">
            <img class="cover live" src="${escapeHtml(roomInfo.cover)}" />
            <div class="cover-scrim"></div>
            <span class="live-badge-status ${isLive ? 'live-on' : 'live-off'}" data-layout-key="liveBadge">${isLive ? '直播中' : '未开播'}</span>
        </div>
        <div class="content" data-layout-key="content">
            <div class="header" data-layout-key="header">
                <div class="header-left">
                    <div class="avatar-wrapper" data-layout-key="avatar">
                        <img class="avatar no-frame" src="${escapeHtml(anchorInfo.base_info?.face)}" onerror="this.onerror=null;this.src='https://i0.hdslb.com/bfs/face/member/noface.jpg'">
                    </div>
                    <div class="user-info">
                        <span class="user-name" data-layout-key="authorName">${escapeHtml(anchorInfo.base_info?.uname || 'Unknown')}</span>
                        <span class="pub-time" data-layout-key="roomId">直播间: ${roomInfo.room_id}</span>
                    </div>
                </div>
            </div>
            <div class="title" data-layout-key="title">${parseRichText(resolvedTitle.richTextNodes, resolvedTitle.text, emojiContext)}</div>
            <div class="stats" data-layout-key="stats">
                ${isLive && popularity ? `<span class="stat-item">${ICONS.fire} ${escapeHtml(popularity)}</span>` : ''}
                ${areas ? `<span class="stat-item">${ICONS.tag} ${areas}</span>` : ''}
            </div>
        </div>
    `;
}

module.exports = { renderLiveContent };
