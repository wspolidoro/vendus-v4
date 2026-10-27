import fs from 'node:fs';
import path from 'node:path';
import postgres from 'postgres';

let databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl && fs.existsSync('.env.local')) {
  const envContent = fs.readFileSync('.env.local', 'utf-8');
  const match = envContent.match(/^DATABASE_URL=(.+)$/m);
  if (match) databaseUrl = match[1].trim().replace(/^["']|["']$/g, '');
}

if (!databaseUrl) {
  console.error('❌ DATABASE_URL não definida. Defina no ambiente ou em .env.local.');
  process.exit(1);
}

const DATABASE_URL = databaseUrl;

const migrationsDir = path.resolve('supabase/migrations_shared');
const migrationFiles = [
  '00000000000001_extensions_and_types.sql',
  '00000000000002_tables.sql',
  '00000000000003_constraints_and_indexes.sql',
  '00000000000004_functions.sql',
  '00000000000005_triggers_and_views.sql',
  '00000000000006_rls_policies.sql',
  '00000000000007_seeds.sql',
];

const sql = postgres(DATABASE_URL, {
  ssl: 'require',
  max: 1,
  idle_timeout: 30,
  connect_timeout: 30,
});

async function run() {
  console.log('🔄 Conectando ao banco de dados Supabase...');
  try {
    const [{ version }] = await sql`SELECT version()`;
    console.log(`✅ Conexão bem-sucedida! ${version.split(' on ')[0]}`);

    // Pre-requisito de esquemas para extensões se não existirem
    await sql`CREATE SCHEMA IF NOT EXISTS pgmq;`;
    await sql`CREATE SCHEMA IF NOT EXISTS vault;`;
    await sql`CREATE SCHEMA IF NOT EXISTS extensions;`;

    for (const file of migrationFiles) {
      const filePath = path.join(migrationsDir, file);
      if (!fs.existsSync(filePath)) {
        console.warn(`⚠️ Arquivo não encontrado: ${file}`);
        continue;
      }
      console.log(`\n⏳ Executando: ${file}...`);
      const content = fs.readFileSync(filePath, 'utf-8');
      
      // Executa o script
      await sql.unsafe(content);
      console.log(`✅ ${file} aplicado com sucesso!`);
    }

    // Validação final de tabelas criadas
    const tables = await sql`
      SELECT count(*)::int as count 
      FROM information_schema.tables 
      WHERE table_schema = 'public';
    `;
    console.log(`\n🎉 Todas as migrações foram aplicadas com sucesso!`);
    console.log(`📊 Total de tabelas criadas no schema public: ${tables[0].count}`);

  } catch (err) {
    console.error('\n❌ Erro durante a execução:', err.message || err);
    if (err.position) console.error('Posição do erro:', err.position);
    if (err.detail) console.error('Detalhe:', err.detail);
    if (err.hint) console.error('Dica:', err.hint);
    process.exit(1);
  } finally {
    await sql.end();
  }
}

run();
