'use strict'

const { resolveUrl } = require('../link/urlRedirectResolver')

// 允许展开的域名白名单，防止 SSRF 跟随任意跳转
const ALLOWED_REDIRECT_HOSTS = new Set([
    'v.douyin.com',
    'jx.douyin.com',
    'www.douyin.com',
    'm.douyin.com',
    'iesdouyin.com',
    'www.iesdouyin.com',
    'jingxuan.douyin.com',
    'xhslink.com',
    'xhslink.cn',
    'www.xiaohongshu.com',
])

const SHORT_LINK_DOMAINS = [
    /https?:\/\/v\.douyin\.com\/[a-zA-Z0-9_\-]+/,
    /https?:\/\/jx\.douyin\.com\/[a-zA-Z0-9_\-]+/,
    /https?:\/\/xhslink\.(com|cn)\/[A-Za-z0-9._?%&+=\/#@\-]+/,
]

function isDouyinOrXhsShortLink(url) {
    return SHORT_LINK_DOMAINS.some((r) => r.test(url))
}

function expandExternalShortUrl(shortUrl, maxHops = 4) {
    return resolveUrl(shortUrl, {
        maxHops,
        hopTimeoutMs: 5000,
        timeoutMs: 8000,
        allowedHosts: ALLOWED_REDIRECT_HOSTS,
        fallbackGetOnNonRedirect: true
    })
}

module.exports = { isDouyinOrXhsShortLink, expandExternalShortUrl }
