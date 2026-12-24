// 统一的设计系统配置
const DESIGN_SYSTEM = {
    // 统一字体配置
    typography: {
        title: '42px',           // 主标题
        subtitle: '28px',        // 副标题
        sectionTitle: '26px',    // 章节标题
        body: '24px',            // 正文
        caption: '20px',         // 说明文字
        small: '16px'            // 小字
    },
    
    // 统一圆角（superellipse(1.6) 切点补偿系数 1.433 = (√2 - 1) / (√2 * (1 - 2^(-1/2^1.6)))）
    cornerShape: 'superellipse(1.6)',
    cornerOffsetFactor: 1.433,
    radius: {
        xs: '9px',
        sm: '12px',
        md: '18px',
        lg: '24px',
        card: '36px',
        container: '64.66px'
    },
    
    // 统一间距
    spacing: {
        inset: '10px',
        container: '20px',
        section: '28px',        // 章节间距
        item: '16px'            // 项目间距
    }
};

const PREVIEW_FONT_FALLBACK_CHAIN = '"Noto Sans CJK SC", "Noto Sans Sinhala", "Noto Color Emoji", sans-serif'

function buildPreviewFontFamily(customFontFamilies = []) {
    const customFamilies = Array.isArray(customFontFamilies) ? customFontFamilies : []
    if (customFamilies.length === 0) return PREVIEW_FONT_FALLBACK_CHAIN
    return `${customFamilies.join(', ')}, ${PREVIEW_FONT_FALLBACK_CHAIN}`
}

// 统一的CSS生成函数
function generateUnifiedCSS(colorData, viewport, options = {}) {
    const {
        currentType,
        badgeColor,
        gradientMix,
        gradientAtmosphere = gradientMix,
        gradientContent = '',
        gradientOverlay = ''
    } = colorData;
    const { width = 1000 } = viewport;
    const { customFontsCss = '', customFontFamilies = [] } = options;

    return `
        <style>
            /* Custom Fonts */
            ${customFontsCss}

            /* 统一设计Token */
            :root {
                /* 调色板 - 浅色模式 */
                --color-bg: #F5F7FA;
                --color-card-bg: rgba(255, 255, 255, 0.95);
                --color-text: #171C26;
                --color-subtext: #596579;
                --color-border: rgba(15, 23, 42, 0.08);
                --color-strip-divider: rgba(15, 23, 42, 0.045);
                --color-soft-bg: #F4F6FA;
                --color-soft-bg-2: #ECEFF5;
                --gradient-mix: ${gradientMix};
                --gradient-atmosphere: ${gradientAtmosphere};
                --gradient-content: ${gradientContent || 'none'};
                --gradient-overlay: ${gradientOverlay || 'none'};

                /* 强调色 */
                --color-primary: ${currentType?.color || '#FB7299'};
                --color-secondary: #007FA9;
                --color-topic: #3E5E7E;
                --color-icon: #8592A7;
                --color-emphasis: #FF6699;

                /* 统一圆角 */
                --corner-shape: ${DESIGN_SYSTEM.cornerShape};
                --corner-offset-factor: ${DESIGN_SYSTEM.cornerOffsetFactor};
                --radius-xs: ${DESIGN_SYSTEM.radius.xs};
                --radius-sm: ${DESIGN_SYSTEM.radius.sm};
                --radius-md: ${DESIGN_SYSTEM.radius.md};
                --radius-lg: ${DESIGN_SYSTEM.radius.lg};
                --radius-card: ${DESIGN_SYSTEM.radius.card};
                --radius-container: calc(var(--radius-card) + var(--spacing-container) * var(--corner-offset-factor));
                --radius-inset: calc(var(--radius-lg) - var(--spacing-inset) * var(--corner-offset-factor));

                /* 统一阴影 */
                --shadow-sm: 0 2px 8px rgba(0, 0, 0, 0.06);
                --shadow-md: 0 6px 20px rgba(0, 0, 0, 0.10);
                --shadow-lg: 0 10px 32px rgba(0, 0, 0, 0.14);
                --shadow-card: 0 8px 32px rgba(0, 0, 0, 0.08), 0 2px 8px rgba(0, 0, 0, 0.04);

                /* 统一字体大小 */
                --font-title: ${DESIGN_SYSTEM.typography.title};
                --font-subtitle: ${DESIGN_SYSTEM.typography.subtitle};
                --font-section-title: ${DESIGN_SYSTEM.typography.sectionTitle};
                --font-body: ${DESIGN_SYSTEM.typography.body};
                --font-caption: ${DESIGN_SYSTEM.typography.caption};
                --font-small: ${DESIGN_SYSTEM.typography.small};

                /* 统一间距 */
                --spacing-inset: ${DESIGN_SYSTEM.spacing.inset};
                --spacing-container: ${DESIGN_SYSTEM.spacing.container};
                --spacing-section: ${DESIGN_SYSTEM.spacing.section};
                --spacing-item: ${DESIGN_SYSTEM.spacing.item};
            }

            /* Pseudo-elements must follow :where() to match in Chromium. */
            :where(*), :where(*)::before, :where(*)::after {
                corner-shape: var(--corner-shape);
            }
            :where(
                .avatar, .orig-author-avatar, .author-verify-badge,
                .charging-mark, .live-badge-status, .live-photo-badge,
                .embedded-resource-badge, .cmd-tag, .count-badge
            ), :where(.live-badge-status)::before {
                corner-shape: round;
                border-radius: 999px;
            }

            /* 深色主题 */
            .theme-dark {
                --color-bg: rgba(0, 0, 0, 0.85);
                --color-card-bg: rgba(24, 29, 38, 0.94);
                --color-text: #E8EAED;
                --color-subtext: #A8ADB4;
                --color-border: rgba(255, 255, 255, 0.09);
                --color-strip-divider: rgba(255, 255, 255, 0.075);
                --color-soft-bg: #222936;
                --color-soft-bg-2: #2A3242;
                --color-primary: ${badgeColor || '#FB7299'};

                --color-secondary: #60D6FF;
                --color-topic: #91B2D4;
                --color-icon: #8593A9;
                --shadow-sm: 0 2px 8px rgba(0, 0, 0, 0.12);
                --shadow-md: 0 6px 20px rgba(0, 0, 0, 0.18);
                --shadow-lg: 0 10px 32px rgba(0, 0, 0, 0.22);
                --shadow-card: var(--shadow-md);
            }

            body {
                margin: 0;
                padding: 0;
                background: transparent;
                width: ${width}px;
                min-width: ${width}px;
                max-width: ${width}px;
                font-family: ${buildPreviewFontFamily(customFontFamilies)};
                -webkit-font-smoothing: antialiased;
                -moz-osx-font-smoothing: grayscale;
            }

            /* 统一容器样式 */
            .container {
                padding: var(--spacing-container);
                background: var(--color-bg);
                box-sizing: border-box;
                width: 100%;
                font-variant-numeric: tabular-nums;
                display: inline-flex;
                flex-direction: column;
                align-items: flex-start;
                border-radius: var(--radius-container);
                transition: background-color .3s ease;
            }

            /* 统一卡片样式 - 毛玻璃效果 */
            .card {
                position: relative;
                background: var(--color-card-bg);
                border-radius: var(--radius-card);
                overflow: hidden;
                box-shadow: var(--shadow-card);
                border: 1px solid var(--color-border);
                transition: background-color .3s ease, box-shadow .3s ease, border-color .3s ease;
                backdrop-filter: blur(24px) saturate(180%);
                -webkit-backdrop-filter: blur(24px) saturate(180%);
                padding: 0;
                width: 100%;
                box-sizing: border-box;
            }

            /* 统一渐变背景 - 增强版 */
            .container.gradient-bg { position: relative; }
            .container.gradient-bg::before {
                content: '';
                position: absolute;
                inset: 0;
                background: var(--gradient-atmosphere);
                z-index: 0;
                border-radius: var(--radius-container);
            }
            @supports (backdrop-filter: blur(2px)) {
                .container.gradient-bg::before {
                    backdrop-filter: blur(4px);
                }
            }
            .container.gradient-bg::after {
                content: '';
                position: absolute;
                inset: 0;
                background: var(--gradient-overlay), var(--gradient-content);
                z-index: 0;
                border-radius: var(--radius-container);
                pointer-events: none;
            }
            .container.gradient-bg > * {
                position: relative;
                z-index: 1;
            }

            .type-badge.card-top-strip {
                width: 100%;
                box-sizing: border-box;
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 16px;
                padding: 15px 30px;
                border-bottom: 1px solid var(--color-strip-divider);
                background: transparent;
                white-space: nowrap;
            }
            .type-badge-left {
                display: inline-flex;
                align-items: center;
                gap: 8px;
                min-width: 0;
                color: var(--color-text);
                font-size: 19px;
                font-weight: 600;
            }
            .type-badge-platform {
                display: inline-flex;
                align-items: center;
                gap: 7px;
                flex: none;
                color: var(--color-subtext);
                font-size: 17px;
                font-weight: 500;
                opacity: 0.88;
            }
            .badge-icon, .platform-icon {
                display: inline-flex;
                align-items: center;
                justify-content: center;
                flex: none;
            }
            .badge-icon {
                width: 20px;
                height: 20px;
                color: var(--color-subtext);
            }
            .platform-icon {
                width: 19px;
                height: 19px;
                color: currentColor;
            }
            .badge-icon svg, .platform-icon svg {
                display: block;
                width: 100%;
                height: 100%;
            }
            .badge-label, .platform-label {
                display: inline-flex;
                align-items: center;
                line-height: 1.25;
            }
            .charging-mark {
                display: inline-flex;
                align-items: center;
                gap: 4px;
                margin-left: 4px;
                padding: 3px 10px;
                font-size: 14px;
                font-weight: 600;
                line-height: 1.2;
                color: #B45309;
                background: rgba(245, 158, 11, 0.14);
            }
            .theme-dark .charging-mark {
                color: #FBBF24;
                background: rgba(251, 191, 36, 0.16);
            }
            .charging-mark svg {
                display: block;
                width: 14px;
                height: 14px;
                flex: none;
            }

            /* 充电专属动态占位样式 */
            .charging-blocked-hint {
                padding: 24px 0 14px;
                color: var(--color-subtext);
                text-align: center;
                line-height: 1.7;
            }

            .charging-blocked-panel {
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                position: relative;
                overflow: hidden;
                gap: 10px;
                width: 100%;
                max-width: 100%;
                aspect-ratio: 21 / 9;
                box-sizing: border-box;
                padding: 26px 34px;
                border-radius: var(--radius-lg);
                border: 1px solid var(--color-border);
                background: rgba(0, 0, 0, 0.045);
                box-shadow: var(--shadow-sm);
                backdrop-filter: blur(8px);
                -webkit-backdrop-filter: blur(8px);
            }

            .charging-blocked-panel--with-bg {
                padding: 22px 28px;
                background: transparent;
                backdrop-filter: none;
                -webkit-backdrop-filter: none;
            }

            .charging-blocked-bg {
                position: absolute;
                inset: 0;
                width: 100%;
                height: 100%;
                object-fit: cover;
            }

            .charging-blocked-bg--day {
                display: block;
            }

            .charging-blocked-bg--dark {
                display: none;
            }

            .theme-dark .charging-blocked-bg--day {
                display: none;
            }

            .theme-dark .charging-blocked-bg--dark {
                display: block;
            }

            .charging-blocked-overlay {
                position: absolute;
                inset: 0;
                background: rgba(255, 255, 255, 0.45);
            }

            .theme-dark .charging-blocked-overlay {
                background: rgba(0, 0, 0, 0.5);
            }

            .charging-blocked-text {
                position: relative;
                z-index: 1;
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                gap: 8px;
                width: min(92%, 780px);
                padding: 8px 10px;
            }

            .theme-dark .charging-blocked-panel {
                background: rgba(255, 255, 255, 0.08);
            }

            .charging-blocked-hint p {
                margin: 0;
                font-size: calc(var(--font-caption) + 5px);
                font-weight: 500;
                line-height: 1.55;
                color: rgba(33, 38, 45, 0.92);
                text-shadow: 0 1px 2px rgba(255, 255, 255, 0.2);
            }

            .charging-blocked-hint p:first-child {
                font-size: calc(var(--font-caption) + 7px);
                font-weight: 600;
            }

            .theme-dark .charging-blocked-hint p {
                color: rgba(255, 255, 255, 0.93);
                text-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
            }

            /* 统一标题样式 */
            .page-title {
                font-size: var(--font-title);
                font-weight: 700;
                color: var(--color-text);
                margin-bottom: 8px;
                letter-spacing: 1px;
                text-align: center;
            }

            .page-subtitle {
                font-size: var(--font-subtitle);
                color: var(--color-subtext);
                font-weight: 500;
                text-align: center;
            }

            /* 统一章节标题 */
            .section {
                margin-bottom: var(--spacing-section);
            }

            .section-title {
                font-size: var(--font-section-title);
                font-weight: 700;
                color: var(--color-text);
                margin-bottom: var(--spacing-item);
                display: flex;
                align-items: center;
                gap: 10px;
            }

            /* 统一标题分隔线 */
            .header-divider {
                border-bottom: 2px solid var(--color-border);
                padding-bottom: 20px;
                margin-bottom: var(--spacing-section);
            }

            /* 统一数量徽章 */
            .count-badge {
                background: var(--color-primary);
                color: white;
                font-size: 14px;
                padding: 2px 8px;
                font-weight: bold;
            }

            /* 统一页脚 */
            .footer {
                text-align: center;
                font-size: var(--font-small);
                color: var(--color-subtext);
                margin-top: 12px;
                font-weight: 400;
                opacity: 0.8;
            }
        </style>
    `;
}

// 统一的Type Badge渲染函数
function renderUnifiedTypeBadge(type, label, icon, isVisible = true, options = {}) {
    if (!isVisible) return ''
    const { layoutAttr = '', platform, chargingIcon } = options
    return `
        <div class="type-badge card-top-strip"${layoutAttr}>
            <span class="type-badge-left">
                <span class="badge-icon">${icon}</span>
                <span class="badge-label">${label}</span>
                ${chargingIcon ? `<span class="charging-mark" title="充电专属" aria-label="充电专属">${chargingIcon}<span>充电专属</span></span>` : ''}
            </span>
            ${platform ? `<span class="type-badge-platform">
                <span class="platform-icon">${platform.icon}</span>
                <span class="platform-label">${platform.label}</span>
            </span>` : ''}
        </div>`
}

// 统一的页面头部渲染函数
function renderUnifiedHeader(title, subtitle = '', showDivider = true) {
    return `
        <div class="header ${showDivider ? 'header-divider' : ''}">
            <h1 class="page-title">${title}</h1>
            ${subtitle ? `<div class="page-subtitle">${subtitle}</div>` : ''}
        </div>
    `;
}

// 统一的页脚渲染函数
function renderUnifiedFooter(text, extraContent = '') {
    return `
        <div class="footer">
            ${extraContent}
            <div>${text}</div>
        </div>
    `;
}

// 导出统一配置
module.exports = {
    DESIGN_SYSTEM,
    buildPreviewFontFamily,
    generateUnifiedCSS,
    renderUnifiedTypeBadge,
    renderUnifiedHeader,
    renderUnifiedFooter
};
