migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('users')
    // Usuários comuns podem atualizar o próprio perfil, mas não o campo 'role'.
    // Administradores e consultores continuam podendo atualizar seus dados.
    users.updateRule =
      "id = @request.auth.id && (@request.auth.role = 'admin' || @request.auth.role = 'consultor' || @request.body.role:changed = false)"
    app.save(users)
  },
  (app) => {
    const users = app.findCollectionByNameOrId('users')
    users.updateRule = 'id = @request.auth.id'
    app.save(users)
  },
)
