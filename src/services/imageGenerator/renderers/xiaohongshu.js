'use strict'

const { renderExternalVideo, renderExternalNote } = require('./components/externalCard')

function renderXhsVideoContent({ data }, emojiContext = null) {
    return renderExternalVideo(data, data.video_duration, emojiContext)
}

function renderXhsNoteContent({ data }, emojiContext = null) {
    return renderExternalNote(data, emojiContext, { images: data.images || [], desc: data.desc })
}

module.exports = { renderXhsVideoContent, renderXhsNoteContent }
