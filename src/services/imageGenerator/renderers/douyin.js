'use strict'

const { renderExternalVideo, renderExternalNote } = require('./components/externalCard')

function renderDouyinVideoContent({ data }, emojiContext = null) {
    return renderExternalVideo(data, data.duration, emojiContext)
}

function renderDouyinNoteContent({ data }, emojiContext = null) {
    return renderExternalNote(data, emojiContext, { images: data.images || [] })
}

function renderDouyinLivePhotoContent({ data }, emojiContext = null) {
    const images = (data.livePhotos || []).map(photo => photo.cover)
    return renderExternalNote(data, emojiContext, { images, live: true })
}

module.exports = { renderDouyinVideoContent, renderDouyinNoteContent, renderDouyinLivePhotoContent }
