import net from 'node:net';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { MongoMemoryServer } from 'mongodb-memory-server';

const SMTP_PORT = Number(process.env.E2E_SMTP_PORT || 2525);
const MOCK_HTTP_PORT = Number(process.env.E2E_MOCK_PORT || 4099);
const APP_PORT = Number(process.env.E2E_APP_PORT || 3100);

const capturedEmails = new Map();

function startMockSmtpServer(port) {
  const server = net.createServer((socket) => {
    let buffer = '';
    let inData = false;
    let dataLines = [];
    let recipient = '';

    socket.write('220 localhost ESMTP Mock\r\n');

    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      while (buffer.includes('\r\n')) {
        const idx = buffer.indexOf('\r\n');
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);

        if (inData) {
          if (line === '.') {
            inData = false;
            const raw = dataLines.join('\n');
            if (recipient) {
              capturedEmails.set(recipient.toLowerCase(), raw);
            }
            dataLines = [];
            socket.write('250 2.0.0 OK queued\r\n');
          } else {
            dataLines.push(line.replace(/^\.\./, '.'));
          }
          continue;
        }

        const upper = line.toUpperCase();
        if (upper.startsWith('EHLO') || upper.startsWith('HELO')) {
          socket.write('250-localhost\r\n250 AUTH PLAIN LOGIN\r\n');
        } else if (upper.startsWith('AUTH PLAIN')) {
          socket.write('235 2.7.0 Authentication successful\r\n');
        } else if (upper.startsWith('AUTH LOGIN')) {
          socket.write('334 VXNlcm5hbWU6\r\n');
        } else if (upper.startsWith('MAIL FROM:')) {
          socket.write('250 2.1.0 OK\r\n');
        } else if (upper.startsWith('RCPT TO:')) {
          const match = line.match(/<([^>]+)>/);
          recipient = match ? match[1] : line.slice(8).trim();
          socket.write('250 2.1.5 OK\r\n');
        } else if (upper === 'DATA') {
          inData = true;
          socket.write('354 Start mail input; end with <CRLF>.<CRLF>\r\n');
        } else if (upper === 'QUIT') {
          socket.write('221 Bye\r\n');
          socket.end();
        } else {
          // AUTH username/password lines
          socket.write('235 2.7.0 Authentication successful\r\n');
        }
      }
    });
  });

  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

function buildMockAiResponse(body) {
  const fullText = JSON.stringify(body?.messages || '');

  if (fullText.includes('Study Coach')) {
    return JSON.stringify({
      summary: 'You have strong fundamentals and should review cellular respiration.',
      weakTopics: ['Cellular Respiration'],
      explanations: [
        {
          questionId: 'q1',
          questionText: 'What is the powerhouse of the cell?',
          topic: 'Cellular Respiration',
          explanation: 'Mitochondria produce ATP through oxidative phosphorylation.',
          tip: 'Remember: Mighty Mitochondria make ATP.',
        },
      ],
    });
  }

  if (fullText.includes('rubric') && fullText.includes('student_answer')) {
    return JSON.stringify({
      score: 9,
      strengths: ['Accurate definition'],
      missingPoints: [],
      improvedAnswer: 'Clear and complete answer.',
      feedback: 'Great explanation!',
    });
  }

  // Detect requested total_questions
  const countMatch = fullText.match(/EXACTLY (\d+) questions/i);
  const count = countMatch ? Math.min(10, Math.max(1, Number(countMatch[1]))) : 3;

  const questions = Array.from({ length: count }).map((_, idx) => ({
    question_type: 'single_correct',
    question_text: `E2E Quiz Question ${idx + 1}: Which organelle generates ATP?`,
    options: [
      { id: 1, text: 'Mitochondria' },
      { id: 2, text: 'Golgi Apparatus' },
      { id: 3, text: 'Lysosome' },
      { id: 4, text: 'Vacuole' },
    ],
    correct_answers: [1],
    reason: 'Mitochondria are responsible for cellular ATP production.',
    topic: 'Cell Biology',
  }));

  return JSON.stringify({
    quiz: {
      meta: {
        title: 'E2E Cell Biology Quiz',
        category: 'science',
        description: 'Automated E2E quiz covering cell organelles.',
      },
      questions,
    },
  });
}

function startMockHttpServer(port) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${port}`);

    if (req.method === 'GET' && url.pathname === '/e2e/last-email') {
      const to = (url.searchParams.get('to') || '').toLowerCase();
      const raw = capturedEmails.get(to) || '';
      const decoded = raw.replace(/=\r?\n/g, '').replace(/=3D/g, '=');
      const linkMatch = decoded.match(/https?:\/\/[^\s"<>]+\/verify-email\?[^\s"<>]+/);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ found: Boolean(raw), verifyUrl: linkMatch?.[0] || null }));
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/v1/chat/completions') {
      let bodyStr = '';
      for await (const chunk of req) bodyStr += chunk;
      let parsed = {};
      try {
        parsed = JSON.parse(bodyStr);
      } catch {}

      const content = buildMockAiResponse(parsed);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          id: 'mock-completion',
          model: parsed.model || 'mock/free:free',
          choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
        })
      );
      return;
    }

    res.writeHead(404);
    res.end('Not Found');
  });

  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

async function main() {
  const mongod = await MongoMemoryServer.create();
  const mongoUri = mongod.getUri();
  const smtpServer = await startMockSmtpServer(SMTP_PORT);
  const mockHttpServer = await startMockHttpServer(MOCK_HTTP_PORT);

  const env = {
    ...process.env,
    NODE_ENV: 'production',
    PORT: String(APP_PORT),
    MONGODB_URI: mongoUri,
    AUTH_SECRET: 'e2e-test-auth-secret-at-least-32-chars-long',
    NEXTAUTH_URL: `http://127.0.0.1:${APP_PORT}`,
    NEXT_PUBLIC_APP_URL: `http://127.0.0.1:${APP_PORT}`,
    OPENROUTER_API_KEY: 'e2e-mock-openrouter-key',
    OPENROUTER_BASE_URL: `http://127.0.0.1:${MOCK_HTTP_PORT}/api/v1/chat/completions`,
    AI_DEFAULT_PROVIDER: 'openrouter',
    AI_MODELS: 'openrouter:mock/free:free',
    GITHUB_CLIENT_ID: 'e2e-gh-id',
    GITHUB_CLIENT_SECRET: 'e2e-gh-secret',
    FACEBOOK_CLIENT_ID: 'e2e-fb-id',
    FACEBOOK_CLIENT_SECRET: 'e2e-fb-secret',
    TWITTER_CLIENT_ID: 'e2e-tw-id',
    TWITTER_CLIENT_SECRET: 'e2e-tw-secret',
    GOOGLE_CLIENT_ID: 'e2e-gg-id',
    GOOGLE_CLIENT_SECRET: 'e2e-gg-secret',
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: String(SMTP_PORT),
    SMTP_USER: 'test@quizai.local',
    SMTP_PASS: 'testpass',
    SMTP_FROM: 'no-reply@quizai.local',
    DISABLE_RATE_LIMIT: 'true',
  };

  const child = spawn(
    process.execPath,
    ['node_modules/next/dist/bin/next', 'start', '-p', String(APP_PORT), '-H', '127.0.0.1'],
    {
      stdio: 'inherit',
      env,
    }
  );

  const cleanup = async () => {
    child.kill('SIGTERM');
    smtpServer.close();
    mockHttpServer.close();
    await mongod.stop();
    process.exit(0);
  };

  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
  child.on('exit', async (code) => {
    smtpServer.close();
    mockHttpServer.close();
    await mongod.stop();
    process.exit(code ?? 0);
  });
}

main().catch((err) => {
  console.error('E2E server error:', err);
  process.exit(1);
});
