'use strict'

const assert = require('assert')
const dns = require('dns')
const https = require('https')
const { extractLinksFromMessage } = require('../../../src/services/link/linkExtractor')
const linkService = require('../../../src/services/link')
const resolver = require('../../../src/services/link/urlRedirectResolver')

describe('linkExtractor service', function () {
    it('www 空间收藏夹链接只产生一个完整的收藏夹 descriptor', function () {
        const links = extractLinksFromMessage('https://www.bilibili.com/space/123/favlist?fid=456', '10001')

        assert.strictEqual(links.length, 1)
        assert.deepStrictEqual(links[0], {
            type: 'favorite_list',
            id: '456',
            cacheKey: 'favorite_list|video:456|10001',
            match: 'https://www.bilibili.com/space/123/favlist?fid=456',
            meta: {
                url: 'https://www.bilibili.com/space/123/favlist?fid=456',
                mediaId: '456',
                favoriteType: 'video',
                uniqueId: 'video:456'
            },
            sourceToken: 'https://www.bilibili.com/space/123/favlist?fid=456'
        })
    })

    it('将用户动态页解析为用户页', function () {
        const links = extractLinksFromMessage('https://space.bilibili.com/401742377/dynamic', '10001')

        assert.deepStrictEqual(links[0], {
            type: 'user',
            id: '401742377',
            cacheKey: 'user|401742377|10001',
            match: 'https://space.bilibili.com/401742377/dynamic',
            meta: {},
            sourceToken: 'https://space.bilibili.com/401742377/dynamic'
        })
    })

    it('将 www 空间动态页解析为用户页', function () {
        const links = extractLinksFromMessage('https://www.bilibili.com/space/401742377/dynamic', '10001')

        assert.deepStrictEqual(links[0], {
            type: 'user',
            id: '401742377',
            cacheKey: 'user|401742377|10001',
            match: 'https://www.bilibili.com/space/401742377/dynamic',
            meta: {},
            sourceToken: 'https://www.bilibili.com/space/401742377/dynamic'
        })
    })

    it('将带空格标签的 Markdown 小红书链接解析为目标 URL', function () {
        const links = extractLinksFromMessage(
            '[打开这条笔记](https://www.xiaohongshu.com/explore/68feefe40000000007030c4a?xsec_token=TOKEN\\&xsec_source=pc_feed)',
            '10001'
        )

        assert.strictEqual(links.length, 1)
        assert.strictEqual(links[0].type, 'xhs_note')
        assert.strictEqual(links[0].meta.queryString, '?xsec_token=TOKEN&xsec_source=pc_feed')
    })

    it('B 站视频链接查询参数含 av0/av/BV/短码时只解析路径中的主视频', function () {
        const realUrl = 'https://www.bilibili.com/video/BV1waUkzwEXd?buvid=Y5463C5DED87FB4840FA83324862EB7D5DCA&from_spmid=tm.recommend.0.0&is_story_h5=false&mid=xzzRgOEjRaNav0HoyyGo3A%3D%3D&p=1&plat_id=116&share_from=ugc&share_medium=iphone&share_plat=ios&share_session_id=f1be99a9-c580-4d7a-b5a6-9fa27a16776d&share_source=QQ&share_tag=s_i&spmid=united.player-video-detail.0.0&timestamp=1798005294&unique_k=SOA7rbl&up_id=356140916'
        const links = extractLinksFromMessage(realUrl, '10001')

        assert.strictEqual(links.length, 1)
        assert.strictEqual(links[0].type, 'video')
        assert.strictEqual(links[0].id, 'BV1waUkzwEXd')

        const noisyUrl = 'https://www.bilibili.com/video/BV1waUkzwEXd?mid=av12345&other=BV1ZHiyBkExG&fav=ml999&aud=au888&list=am777&read=rl666#av555'
        const noisyLinks = extractLinksFromMessage(noisyUrl, '10001')

        assert.strictEqual(noisyLinks.length, 1)
        assert.strictEqual(noisyLinks[0].type, 'video')
        assert.strictEqual(noisyLinks[0].id, 'BV1waUkzwEXd')
    })

    it('外站短链或第三方 URL 的查询参数包含 B 站链接时不会误拆出 B 站视频', function () {
        const douyin = extractLinksFromMessage(
            'https://v.douyin.com/abc123?refer=https://www.bilibili.com/video/BV1ZHiyBkExG',
            '10001'
        )
        assert.deepStrictEqual(douyin.map((link) => [link.type, link.id]), [['douyin_short', 'abc123']])

        const xhs = extractLinksFromMessage(
            'https://xhslink.com/a/abc123?refer=https://www.bilibili.com/video/BV1ZHiyBkExG',
            '10001'
        )
        assert.strictEqual(xhs.length, 1)
        assert.strictEqual(xhs[0].type, 'xhs_short')

        const thirdParty = extractLinksFromMessage(
            'https://example.com/search?q=av12345&v=BV1waUkzwEXd&f=ml999&a=AU654321&r=RL43210',
            '10001'
        )
        assert.deepStrictEqual(thirdParty, [])

        const bilibiliSearch = extractLinksFromMessage(
            'https://search.bilibili.com/all?keyword=av12345&q=BV1waUkzwEXd',
            '10001'
        )
        assert.deepStrictEqual(bilibiliSearch, [])

        const shortWithQuery = extractLinksFromMessage('https://b23.tv/SOA7rbl?mid=av12345', '10001')
        assert.deepStrictEqual(shortWithQuery, [])
    })

    it('严格校验主机名，拒绝仿冒域名', function () {
        const spoofed = [
            'https://evil-bilibili.com/video/BV1waUkzwEXd',
            'https://bilibili.com.evil.com/video/BV1waUkzwEXd',
            'https://livexbilibili.com/23197314',
            'https://evil-douyin.com/video/7521023890996514083',
            'https://evil-xiaohongshu.com/explore/68feefe40000000007030c4a'
        ]
        for (const url of spoofed) {
            assert.deepStrictEqual(extractLinksFromMessage(url, '10001'), [], `不应匹配仿冒域名 ${url}`)
        }
    })

    it('拒绝无效 0 编号与单词内误匹配，同时保留合法 av 与纯文本短码', function () {
        assert.deepStrictEqual(extractLinksFromMessage('https://www.bilibili.com/video/av0', '10001'), [])
        assert.deepStrictEqual(extractLinksFromMessage('bilibili nav0 fav123 av0 au0 ml0', '10001'), [])
        assert.deepStrictEqual(extractLinksFromMessage('500ml2 foo_au123 code=rl99', '10001'), [])

        const upperAv = extractLinksFromMessage('https://www.bilibili.com/video/AV170001', '10001')
        assert.deepStrictEqual(upperAv.map((link) => [link.type, link.id]), [['video', 'av170001']])

        const bareText = extractLinksFromMessage('听一下AU654321吧，顺便看 bilibili 的 BV1waUkzwEXd 和 av170001', '10001')
        assert.deepStrictEqual(bareText.map((link) => [link.type, link.id]), [
            ['video', 'BV1waUkzwEXd'],
            ['video', 'av170001'],
            ['audio', '654321']
        ])
    })

    it('支持紧贴中文文本、无协议头、协议相对路径及多形态 B 站/小红书结构化链接', function () {
        const glued = extractLinksFromMessage(
            '看看这个https://www.bilibili.com/video/BV1waUkzwEXd?mid=xzzRgOEjRaNav0HoyyGo3A%3D%3D！真好看，还有https://www.bilibili.com/video/BV1ZHiyBkExG快看',
            '10001'
        )
        assert.deepStrictEqual(glued.map((link) => [link.type, link.id]), [
            ['video', 'BV1waUkzwEXd'],
            ['video', 'BV1ZHiyBkExG']
        ])

        const variants = [
            ['https://www.bilibili.com/zh-Hans/video/BV1Da1uz3Eh9?from=share', 'video', 'BV1Da1uz3Eh9'],
            ['https://www.bilibili.com/s/video/BV1waUkzwEXd', 'video', 'BV1waUkzwEXd'],
            ['www.bilibili.com/video/BV1waUkzwEXd', 'video', 'BV1waUkzwEXd'],
            ['//www.bilibili.com/video/BV1waUkzwEXd', 'video', 'BV1waUkzwEXd'],
            ['https://b23.tv/BV1waUkzwEXd', 'video', 'BV1waUkzwEXd'],
            ['https://www.bilibili.com/list/watchlater?bvid=BV1waUkzwEXd', 'video', 'BV1waUkzwEXd'],
            ['https://www.bilibili.com/festival/2026bnj?bvid=BV1waUkzwEXd', 'video', 'BV1waUkzwEXd'],
            ['https://live.bilibili.com/blanc/23197314', 'live', '23197314'],
            ['https://t.bilibili.com/h5/dynamic/detail/1155373742020362274', 'dynamic', '1155373742020362274'],
            ['https://www.bilibili.com/read/mobile/45123193', 'article', '45123193'],
            ['https://www.xiaohongshu.com/user/profile/5f1234567890abcdef123456/68feefe40000000007030c4a?xsec_token=T1', 'xhs_note', '68feefe40000000007030c4a']
        ]

        for (const [url, expectedType, expectedId] of variants) {
            const links = extractLinksFromMessage(url, '10001')
            assert.deepStrictEqual(
                links.map((link) => [link.type, link.id]),
                [[expectedType, expectedId]],
                `结构化解析失败: ${url}`
            )
        }

        const loginTarget = 'https://www.xiaohongshu.com/discovery/item/68feefe40000000007030c4a?xsec_token=T2&xsec_source=pc'
        const xhsLogin = extractLinksFromMessage(
            `https://www.xiaohongshu.com/login?redirectPath=${encodeURIComponent(loginTarget)}`,
            '10001'
        )
        assert.strictEqual(xhsLogin.length, 1)
        assert.strictEqual(xhsLogin[0].type, 'xhs_note')
        assert.strictEqual(xhsLogin[0].id, '68feefe40000000007030c4a')
        assert.strictEqual(xhsLogin[0].meta.queryString, '?xsec_token=T2&xsec_source=pc')

        const badLogin = extractLinksFromMessage(
            `https://www.xiaohongshu.com/login?redirectPath=${encodeURIComponent('https://evil.example/explore/68feefe40000000007030c4a')}`,
            '10001'
        )
        assert.deepStrictEqual(badLogin, [])
    })

    it('短链展开为带 av0 参数的 B 站视频地址时只产出单个视频 descriptor', async function () {
        const originalRequest = https.request
        const originalLookup = dns.promises.lookup
        const landing = 'https://www.bilibili.com/video/BV1waUkzwEXd?mid=xzzRgOEjRaNav0HoyyGo3A%3D%3D&p=1&unique_k=SOA7rbl'

        resolver.__resetCachesForTests()
        dns.promises.lookup = async () => [{ address: '8.8.8.8', family: 4 }]
        https.request = (_url, _options, callback) => ({
            on() { return this },
            end() {
                callback({
                    statusCode: 302,
                    headers: { location: landing },
                    resume() {}
                })
            },
            destroy() {}
        })

        try {
            const prepared = await linkService.prepareIncomingMessageLinks({
                rawMessage: 'https://b23.tv/SOA7rbl',
                groupId: '10001'
            })
            assert.deepStrictEqual(
                prepared.descriptors.map((descriptor) => [descriptor.type, descriptor.id]),
                [['video', 'BV1waUkzwEXd']]
            )
        } finally {
            https.request = originalRequest
            dns.promises.lookup = originalLookup
            resolver.__resetCachesForTests()
        }
    })
})
