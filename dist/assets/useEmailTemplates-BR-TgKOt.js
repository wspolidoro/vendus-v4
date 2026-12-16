import{u as s,e as l,s as r,f as d,g as c,l as n}from"./index-BHKYFBpg.js";const m=[{slug:"team_invite",name:"Convite de Membro",subject:"Você foi convidado como {{role}}!",html_content:`<!DOCTYPE html>
<html>
<head>
  <style>
    body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
    .container { max-width: 600px; margin: 0 auto; padding: 20px; }
    .header { background: linear-gradient(135deg, #6366f1, #8b5cf6); padding: 30px; border-radius: 10px 10px 0 0; text-align: center; }
    .header h1 { color: white; margin: 0; }
    .content { background: #f9fafb; padding: 30px; border-radius: 0 0 10px 10px; }
    .button { display: inline-block; background: #6366f1; color: white; padding: 12px 30px; border-radius: 6px; text-decoration: none; margin: 20px 0; }
    .footer { text-align: center; margin-top: 20px; color: #666; font-size: 12px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>Você foi convidado!</h1>
    </div>
    <div class="content">
      <p>Olá,</p>
      <p>Você foi convidado por <strong>{{invitedByName}}</strong> para se juntar à equipe como <strong>{{role}}</strong>{{squadName}}.</p>
      <p>Clique no botão abaixo para aceitar o convite:</p>
      <p style="text-align: center;">
        <a href="{{inviteLink}}" class="button">Aceitar Convite</a>
      </p>
      <p>Este convite expira em 7 dias.</p>
    </div>
    <div class="footer">
      <p>{{organizationName}}</p>
    </div>
  </div>
</body>
</html>`,variables:[{name:"invitedByName",description:"Nome de quem enviou o convite"},{name:"role",description:"Papel do convidado (Vendedor, Gestor, Admin)"},{name:"squadName",description:"Nome do squad (se aplicável)"},{name:"inviteLink",description:"Link para aceitar o convite"},{name:"organizationName",description:"Nome da organização"}],is_system:!0},{slug:"welcome",name:"Boas-vindas",subject:"Bem-vindo(a) ao time!",html_content:`<!DOCTYPE html>
<html>
<head>
  <style>
    body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
    .container { max-width: 600px; margin: 0 auto; padding: 20px; }
    .header { background: linear-gradient(135deg, #10b981, #059669); padding: 30px; border-radius: 10px 10px 0 0; text-align: center; }
    .header h1 { color: white; margin: 0; }
    .content { background: #f9fafb; padding: 30px; border-radius: 0 0 10px 10px; }
    .footer { text-align: center; margin-top: 20px; color: #666; font-size: 12px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>🎉 Bem-vindo(a)!</h1>
    </div>
    <div class="content">
      <p>Olá <strong>{{userName}}</strong>,</p>
      <p>É um prazer ter você no time! Sua conta foi criada com sucesso na <strong>{{organizationName}}</strong>.</p>
      <p>Acesse a plataforma e comece a vender!</p>
    </div>
    <div class="footer">
      <p>{{organizationName}}</p>
    </div>
  </div>
</body>
</html>`,variables:[{name:"userName",description:"Nome do usuário"},{name:"organizationName",description:"Nome da organização"}],is_system:!0},{slug:"announcement",name:"Comunicado Geral",subject:"{{title}}",html_content:`<!DOCTYPE html>
<html>
<head>
  <style>
    body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
    .container { max-width: 600px; margin: 0 auto; padding: 20px; }
    .header { background: linear-gradient(135deg, #3b82f6, #1d4ed8); padding: 30px; border-radius: 10px 10px 0 0; text-align: center; }
    .header h1 { color: white; margin: 0; font-size: 20px; }
    .content { background: #f9fafb; padding: 30px; border-radius: 0 0 10px 10px; }
    .footer { text-align: center; margin-top: 20px; color: #666; font-size: 12px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>📢 {{title}}</h1>
    </div>
    <div class="content">
      <p>Olá <strong>{{userName}}</strong>,</p>
      <div>{{message}}</div>
      <p style="margin-top: 20px; color: #666; font-size: 14px;">— {{senderName}}</p>
    </div>
    <div class="footer">
      <p>{{organizationName}}</p>
    </div>
  </div>
</body>
</html>`,variables:[{name:"title",description:"Título do comunicado"},{name:"userName",description:"Nome do destinatário"},{name:"message",description:"Conteúdo da mensagem"},{name:"senderName",description:"Nome do remetente"},{name:"organizationName",description:"Nome da organização"}],is_system:!0}];function u(){const{profile:e}=s();return l({queryKey:["email-templates",e==null?void 0:e.organization_id],queryFn:async()=>{const{data:t,error:a}=await r.from("email_templates").select("*").eq("organization_id",e.organization_id).order("created_at",{ascending:!0});if(a)throw a;return!t||t.length===0?m.map((i,o)=>({id:`default-${o}`,organization_id:e.organization_id,...i,is_active:!0,created_at:new Date().toISOString(),updated_at:new Date().toISOString()})):t},enabled:!!(e!=null&&e.organization_id)})}function g(){const e=d(),{profile:t}=s();return c({mutationFn:async a=>{const{error:i}=await r.from("email_templates").insert({organization_id:t.organization_id,...a});if(i)throw i},onSuccess:()=>{e.invalidateQueries({queryKey:["email-templates"]}),n.success("Template criado")},onError:a=>{n.error("Erro ao criar template: "+a.message)}})}function f(){const e=d(),{profile:t}=s();return c({mutationFn:async({id:a,...i})=>{if(a.startsWith("default-")){const{error:o}=await r.from("email_templates").insert([{organization_id:t.organization_id,name:i.name,slug:i.slug,subject:i.subject,html_content:i.html_content,variables:i.variables?JSON.parse(JSON.stringify(i.variables)):null,is_system:i.is_system??!1,is_active:i.is_active??!0}]);if(o)throw o}else{const{error:o}=await r.from("email_templates").update(i).eq("id",a);if(o)throw o}},onSuccess:()=>{e.invalidateQueries({queryKey:["email-templates"]}),n.success("Template atualizado")},onError:a=>{n.error("Erro ao atualizar template: "+a.message)}})}function h(){const e=d();return c({mutationFn:async t=>{const{error:a}=await r.from("email_templates").delete().eq("id",t);if(a)throw a},onSuccess:()=>{e.invalidateQueries({queryKey:["email-templates"]}),n.success("Template excluído")},onError:t=>{n.error("Erro ao excluir template: "+t.message)}})}export{f as a,u as b,h as c,g as u};
