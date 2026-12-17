routerAdd(
  'POST',
  '/backend/v1/documents/bulk-action',
  (e) => {
    const body = e.requestInfo().body || {}
    const ids = body.ids || []
    const action = body.action
    const comment = body.comment || ''

    if (!Array.isArray(ids) || ids.length === 0) return e.badRequestError('No documents selected')
    if (action !== 'approve' && action !== 'reject') return e.badRequestError('Invalid action')

    const authId = e.auth.id
    const authRole = e.auth.getString('role')
    const isStaff = authRole === 'admin' || authRole === 'consultor'

    // Autorização: antes de alterar qualquer documento, confirma que o usuário
    // autenticado é staff, dono do documento ou dono da certificação associada.
    const allowedDocIds = []
    for (const id of ids) {
      let doc
      try {
        doc = $app.findRecordById('documents', id)
      } catch (_) {
        continue
      }
      if (!isStaff) {
        if (doc.getString('user') === authId) {
          allowedDocIds.push(id)
          continue
        }
        let certOwnerId = ''
        try {
          const ownerCert = $app.findRecordById('certifications', doc.getString('certification'))
          certOwnerId = ownerCert.getString('user')
        } catch (_) {}
        if (!certOwnerId || certOwnerId !== authId) {
          return e.forbiddenError('Sem permissão para alterar um ou mais documentos selecionados')
        }
      }
      allowedDocIds.push(id)
    }

    const status = action === 'approve' ? 'aprovado' : 'rejeitado'
    const notifType = action === 'approve' ? 'documents_bulk_approved' : 'documents_bulk_rejected'
    const notifTitle =
      action === 'approve' ? 'Documentos aprovados em lote' : 'Documentos rejeitados em lote'
    const userMap = new Map()

    for (const id of allowedDocIds) {
      try {
        const doc = $app.findRecordById('documents', id)
        $app
          .db()
          .newQuery(
            'UPDATE documents SET status = {:status}, comment = {:comment} WHERE id = {:id}',
          )
          .bind({ status: status, comment: comment, id: id })
          .execute()

        const certId = doc.getString('certification')
        try {
          const cert = $app.findRecordById('certifications', certId)
          const uId = cert.getString('user')
          const cId = cert.getString('consultant')
          if (uId) {
            if (!userMap.has(uId)) userMap.set(uId, { count: 0, certs: new Map() })
            const entry = userMap.get(uId)
            entry.count++
            entry.certs.set(certId, true)
          }
          if (cId && cId !== uId) {
            if (!userMap.has(cId)) userMap.set(cId, { count: 0, certs: new Map() })
            const entry = userMap.get(cId)
            entry.count++
            entry.certs.set(certId, true)
          }
        } catch (_) {}
      } catch (_) {}
    }

    const notifCol = $app.findCollectionByNameOrId('notifications')
    userMap.forEach((data, uId) => {
      const certKeys = []
      data.certs.forEach((_, key) => certKeys.push(key))
      try {
        const notif = new Record(notifCol)
        notif.set('user', uId)
        notif.set('type', notifType)
        notif.set('title', notifTitle)
        notif.set(
          'message',
          data.count +
            ' documento(s) ' +
            (action === 'approve' ? 'aprovado(s)' : 'rejeitado(s)') +
            '.',
        )
        notif.set('is_read', false)
        if (certKeys.length === 1) notif.set('certification', certKeys[0])
        $app.save(notif)
      } catch (_) {}
    })

    return e.json(200, { updated: allowedDocIds.length })
  },
  $apis.requireAuth(),
)
