'use strict'

const { monitorRegex } = require('../../utils/regexMonitor')
const { createLink } = require('./structuredLinkParser')

// 纯文本短码解析器：仅用于已剔除 URL 后的普通文本，绝不扫描 URL 路径或查询参数。
const BARE_CODE_RULES = [
    {
        regex: /(?<![A-Za-z0-9_=/%.-])[mM][lL]([1-9]\d*)(?![A-Za-z0-9_])/,
        type: 'favorite_list',
        extractId: (match) => match[1]
    },
    {
        regex: /(?<![A-Za-z0-9_=/%.-])[aA][uU]([1-9]\d*)(?![A-Za-z0-9_])/,
        type: 'audio',
        extractId: (match) => match[1]
    },
    {
        regex: /(?<![A-Za-z0-9_=/%.-])[aA][mM]([1-9]\d*)(?![A-Za-z0-9_])/,
        type: 'audio_list',
        extractId: (match) => match[1]
    },
    {
        regex: /(?<![A-Za-z0-9_=/%.-])[rR][lL]([1-9]\d*)(?![A-Za-z0-9_])/,
        type: 'article_list',
        extractId: (match) => match[1]
    }
]

const VIDEO_BARE_CODE_RULE = {
    regex: /(?<![A-Za-z0-9_=/%.-])(?:(BV[0-9A-Za-z]{10})|[aA][vV]([1-9]\d*))(?![A-Za-z0-9_])/,
    type: 'video',
    extractId: (match) => (match[1] ? match[1] : `av${match[2]}`)
}

function hasStandaloneBareCode(plainText) {
    if (!plainText || typeof plainText !== 'string') {
        return false
    }
    return BARE_CODE_RULES.some((rule) => rule.regex.test(plainText))
}

function parseBareCodes(plainText, groupId, options = {}) {
    if (!plainText || typeof plainText !== 'string') {
        return []
    }

    const rules = options.allowVideoIds
        ? [VIDEO_BARE_CODE_RULE, ...BARE_CODE_RULES]
        : BARE_CODE_RULES

    const links = []
    for (const rule of rules) {
        const globalRegex = new RegExp(rule.regex.source, 'g')
        const matches = monitorRegex(
            `${rule.type}BareCodeRegex`,
            globalRegex,
            plainText,
            (regex, input) => Array.from(input.matchAll(regex))
        )

        for (const match of matches) {
            const id = rule.extractId(match)
            links.push(createLink(rule.type, id, groupId, match[0], {}, match[0]))
        }
    }

    return links
}

function parseRegexToken(tokenInfo, groupId, options = {}) {
    if (!tokenInfo?.normalizedToken || tokenInfo.isUrl) {
        return []
    }
    return parseBareCodes(tokenInfo.normalizedToken, groupId, options)
}

module.exports = {
    parseBareCodes,
    parseRegexToken,
    hasStandaloneBareCode,
    linkTypes: [VIDEO_BARE_CODE_RULE, ...BARE_CODE_RULES]
}
