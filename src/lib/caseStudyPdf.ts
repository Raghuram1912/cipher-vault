import { jsPDF } from 'jspdf';
import { firebaseProjectId, firebaseStorageBucket } from './firebase';

export interface CaseStudyPdfMetrics {
  userEmail?: string | null;
  totalDocuments?: number;
  encryptedDocuments?: number;
  totalShares?: number;
  auditEvents?: number;
  keyFingerprint?: string | null;
}

interface TableSpec {
  headers: string[];
  colWidths: number[];
  rows: string[][];
}

export function createCaseStudyPdfDoc(metrics?: CaseStudyPdfMetrics): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 297mm
  const marginX = 18;
  const contentWidth = pageWidth - marginX * 2; // 174mm
  const topY = 20;
  const maxY = pageHeight - 18;

  const projectId = firebaseProjectId || 'semiotic-archway-v5v9p';
  const bucketName = firebaseStorageBucket || `${projectId}.firebasestorage.app`;
  const databaseId = 'ai-studio-d2ca43c1-7843-4a1c-bde4-5fb5512563b2';
  const generatedDate = new Date().toISOString().slice(0, 10);

  let y = topY;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > maxY) {
      doc.addPage();
      y = topY;
    }
  };

  const addSectionHeader = (title: string, newPage = false) => {
    if (newPage) {
      doc.addPage();
      y = topY;
    } else {
      ensureSpace(22);
      y += 3;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.setTextColor(30, 64, 175);
    doc.text(title, marginX, y);
    y += 2.2;
    doc.setDrawColor(191, 219, 254);
    doc.setLineWidth(0.6);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 6;
  };

  const addSubHeading = (title: string) => {
    ensureSpace(12);
    y += 1.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(title, marginX, y);
    y += 5;
  };

  const writeParagraph = (
    text: string,
    fontSize = 9.8,
    lineHeight = 4.9,
    color: [number, number, number] = [30, 41, 59]
  ) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(color[0], color[1], color[2]);
    const lines = doc.splitTextToSize(text, contentWidth) as string[];
    for (const line of lines) {
      ensureSpace(lineHeight + 1.5);
      doc.text(line, marginX, y);
      y += lineHeight;
    }
    y += 2.6;
  };

  const writeBullets = (items: { lead: string; body: string }[]) => {
    for (const item of items) {
      const fullText = `${item.lead}: ${item.body}`;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      const lines = doc.splitTextToSize(fullText, contentWidth - 6) as string[];
      ensureSpace(Math.min(lines.length, 2) * 4.8 + 2);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(37, 99, 235);
      doc.text('•', marginX + 1.5, y);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(30, 41, 59);
      for (const line of lines) {
        ensureSpace(5.2);
        doc.text(line, marginX + 6, y);
        y += 4.7;
      }
      y += 1.8;
    }
    y += 1.5;
  };

  const writeCodeBlock = (title: string, lines: string[]) => {
    const lineHeight = 4.1;
    const headerH = 6.5;
    const blockH = headerH + lines.length * lineHeight + 5;
    ensureSpace(blockH + 4);

    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(marginX, y, contentWidth, blockH, 2, 2, 'FD');

    doc.setFillColor(226, 232, 240);
    doc.rect(marginX, y, contentWidth, headerH, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(51, 65, 85);
    doc.text(title, marginX + 4, y + 4.4);

    let cy = y + headerH + 4.2;
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.9);
    doc.setTextColor(15, 23, 42);
    for (const line of lines) {
      doc.text(line, marginX + 4, cy);
      cy += lineHeight;
    }
    y += blockH + 4.5;
  };

  const drawTable = (table: TableSpec) => {
    const cellPadX = 2.5;
    const cellPadY = 2.3;
    const rowLineHeight = 4.2;

    const drawHeaderRow = () => {
      ensureSpace(11);
      doc.setFillColor(15, 23, 42);
      doc.rect(marginX, y - 3.5, contentWidth, 8, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(255, 255, 255);
      let cx = marginX;
      table.headers.forEach((h, idx) => {
        doc.text(h, cx + cellPadX, y + 1.5);
        cx += table.colWidths[idx];
      });
      y += 6.5;
    };

    drawHeaderRow();

    table.rows.forEach((row, rIdx) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.3);
      const wrappedCells = row.map((cell, cIdx) =>
        doc.splitTextToSize(cell, table.colWidths[cIdx] - cellPadX * 2) as string[]
      );
      const maxLines = Math.max(...wrappedCells.map((lines) => lines.length));
      const rowHeight = maxLines * rowLineHeight + cellPadY * 2;

      if (y + rowHeight > maxY) {
        doc.addPage();
        y = topY;
        drawHeaderRow();
      }

      doc.setFillColor(rIdx % 2 === 0 ? 248 : 255, rIdx % 2 === 0 ? 250 : 255, rIdx % 2 === 0 ? 252 : 255);
      doc.setDrawColor(226, 232, 240);
      doc.rect(marginX, y - 2, contentWidth, rowHeight, 'FD');

      let cx = marginX;
      wrappedCells.forEach((lines, cIdx) => {
        doc.setFont('helvetica', cIdx === 0 ? 'bold' : 'normal');
        doc.setFontSize(8.2);
        doc.setTextColor(cIdx === 0 ? 15 : 51, cIdx === 0 ? 23 : 65, cIdx === 0 ? 42 : 85);
        lines.forEach((line, lIdx) => {
          doc.text(line, cx + cellPadX, y + cellPadY + lIdx * rowLineHeight + 0.8);
        });
        cx += table.colWidths[cIdx];
      });

      y += rowHeight;
    });
    y += 5;
  };

  // =========================================================================
  // PAGE 1: FORMAL ACADEMIC COVER PAGE
  // =========================================================================
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(marginX, 20, contentWidth, 68, 3.5, 3.5, 'F');
  doc.setFillColor(37, 99, 235);
  doc.rect(marginX, 20, 4.5, 68, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(96, 165, 250);
  doc.text('ACADEMIC CYBERSECURITY MINI PROJECT · TECHNICAL CASE STUDY REPORT', marginX + 11, 33);

  doc.setFontSize(23);
  doc.setTextColor(255, 255, 255);
  doc.text('CipherVault', marginX + 11, 46);
  doc.setFontSize(16);
  doc.setTextColor(226, 232, 240);
  doc.text('Cloud-Based Secure Document Sharing System', marginX + 11, 55.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    'Client-Side AES-256-GCM Encryption, RSA-OAEP-2048 Hybrid Key Wrapping,',
    marginX + 11,
    67
  );
  doc.text(
    'SHA-256 Integrity Verification, Zero-Trust Firebase Rules & Authenticated QR Routing',
    marginX + 11,
    73
  );

  // Project Specification Card
  y = 98;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(marginX, y, contentWidth, 56, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(30, 64, 175);
  doc.text('SYSTEM & ACADEMIC SPECIFICATION', marginX + 6, y + 8);
  doc.line(marginX + 6, y + 11, marginX + contentWidth - 6, y + 11);

  const specRows: [string, string][] = [
    ['Project Title', 'CipherVault — Cloud-Based Secure Document Sharing System'],
    ['Domain & Focus', 'Applied Cryptography, Zero-Trust Cloud Storage, Web Security'],
    ['Frontend Stack', 'React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons'],
    ['Crypto Primitives', 'AES-256-GCM (96-bit IV), RSA-OAEP-2048, SHA-256, PBKDF2 (100k iter.)'],
    ['Cloud Infrastructure', `Firebase Auth, Cloud Firestore (${databaseId}), Firebase Storage`],
    ['Firebase Project / Bucket', `${projectId}  |  ${bucketName}`],
    ['Report Generated', generatedDate],
  ];

  let sy = y + 17.5;
  for (const [k, v] of specRows) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.7);
    doc.setTextColor(71, 85, 105);
    doc.text(`${k}:`, marginX + 6, sy);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(v, marginX + 48, sy);
    sy += 5.7;
  }

  y = 164;
  if (metrics && (metrics.userEmail || typeof metrics.totalDocuments === 'number')) {
    doc.setFillColor(239, 246, 255);
    doc.setDrawColor(147, 197, 253);
    doc.roundedRect(marginX, y, contentWidth, 20, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(30, 64, 175);
    doc.text('LIVE VAULT POSTURE SNAPSHOT (CAPTURED AT EXPORT)', marginX + 6, y + 7);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(30, 58, 138);
    const snap = [
      `User: ${metrics.userEmail || 'Academic Session'}`,
      `Encrypted Docs: ${metrics.encryptedDocuments ?? 0}/${metrics.totalDocuments ?? 0}`,
      `Shares: ${metrics.totalShares ?? 0}`,
      `Audit Logs: ${metrics.auditEvents ?? 0}`,
      metrics.keyFingerprint ? `Key Fingerprint: ${metrics.keyFingerprint}` : '',
    ]
      .filter(Boolean)
      .join('  ·  ');
    doc.text(snap, marginX + 6, y + 13.8);
    y += 27;
  }

  // Executive Abstract on Cover Page
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(226, 232, 240);
  const abstractY = y;
  doc.roundedRect(marginX, abstractY, contentWidth, 64, 2.5, 2.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('EXECUTIVE ABSTRACT', marginX + 6, abstractY + 8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  doc.setTextColor(51, 65, 85);
  const absText =
    'CipherVault addresses the foundational security gap in conventional cloud file-sharing portals: reliance on server-side trust. Rather than transmitting plaintext files or allowing cloud providers to hold symmetric decryption keys, CipherVault executes a full zero-trust cryptographic pipeline directly inside the browser using the W3C Web Crypto API. Each uploaded document receives a unique 256-bit AES-GCM Data Encryption Key (DEK), a fresh 96-bit CSPRNG Initialization Vector (IV), and an independent SHA-256 plaintext integrity digest. Document sharing is realized through hybrid RSA-OAEP-2048 key wrapping so encrypted binary ciphertexts in Firebase Storage remain opaque to the infrastructure while authorized recipients decrypt seamlessly upon authentication. Access policies, schema validation, zero-PII public key discovery, terminal-state revocation, and immutable audit trails are enforced declaratively through hardened Cloud Firestore and Firebase Storage security rules alongside authenticated QR document routing.';
  const absLines = doc.splitTextToSize(absText, contentWidth - 12) as string[];
  doc.text(absLines, marginX + 6, abstractY + 15);

  // =========================================================================
  // PAGE 2: TABLE OF CONTENTS & SECTION 1 (INTRODUCTION)
  // =========================================================================
  addSectionHeader('Table of Contents', true);
  drawTable({
    headers: ['Section', 'Topic Covered', 'Scope'],
    colWidths: [24, 114, 36],
    rows: [
      ['Section 1', 'Introduction, Motivation & Academic Objectives', 'Background & Goals'],
      ['Section 2', 'Problem Statement & STRIDE Threat Model Analysis', 'Risk Assessment'],
      ['Section 3', 'Zero-Trust System Architecture & End-to-End Flows', 'Architecture Diagram'],
      ['Section 4', 'Cryptographic Design, Key Wrapping & Local Keystore', 'AES / RSA / PBKDF2'],
      ['Section 5', 'Cloud Firestore Schema & Hardened Security Rules', '9 Collections + Rules'],
      ['Section 6', 'QR-Based Document Access & Access-Request Workflow', 'QR Routing & Approval'],
      ['Section 7', 'Software Module Architecture & Technology Stack', 'Codebase Mapping'],
      ['Section 8', 'Adversarial Rules Testing ("The Dirty Dozen")', '12 Security Tests'],
      ['Section 9', 'Cloud Deployment Case Study & Root Cause Fixes', 'Firestore & Storage'],
      ['Section 10', 'Limitations, Future Scope, References & Conclusion', 'Evaluation & Summary'],
    ],
  });

  addSectionHeader('1. Introduction, Motivation & Academic Objectives');
  writeParagraph(
    'Modern academic institutions, healthcare providers, legal teams, and software organizations rely heavily on cloud storage platforms for document collaboration. Despite widespread adoption of Transport Layer Security (TLS) and provider-managed encryption at rest, traditional cloud drives retain full technical capability to read user documents because the cloud vendor manages the decryption keys. A single misconfigured storage bucket, compromised administrator token, or server-side authorization flaw can leak entire document repositories in plaintext.'
  );
  writeParagraph(
    'CipherVault was engineered as an end-to-end cybersecurity mini project demonstrating how modern web standards—specifically the native W3C Web Crypto API and IndexedDB—can move the cryptographic trust boundary entirely onto the user device without sacrificing usability. Users register, authenticate via Firebase Authentication, upload documents with live progress tracking, generate unique document QR codes, share files with granular View Only or View & Download permissions, verify SHA-256 digests on demand, and audit all security events.'
  );
  addSubHeading('1.1 Core Project Objectives');
  writeBullets([
    {
      lead: 'Zero-Plaintext Cloud Storage',
      body: 'Guarantee that neither plaintext document bytes nor unwrapped symmetric AES keys ever leave client browser memory or appear in Cloud Firestore or Firebase Storage.',
    },
    {
      lead: 'Per-Document Cryptographic Isolation',
      body: 'Generate a fresh 256-bit AES-GCM Data Encryption Key (DEK) and unique 96-bit Initialization Vector (IV) for every single uploaded document so compromising one file key compromises no other files.',
    },
    {
      lead: 'Verifiable Data Integrity',
      body: 'Combine AES-GCM 128-bit authentication tags with independent SHA-256 plaintext checksums computed pre-encryption and re-verified post-decryption.',
    },
    {
      lead: 'Multi-User Hybrid Sharing & Instant Revocation',
      body: 'Exchange DEKs across verified users using RSA-OAEP-2048 public keys indexed by SHA-256 email hashes, and lock revoked shares in a terminal state while wiping wrapped recipient keys.',
    },
    {
      lead: 'Authenticated QR Document Workflow',
      body: 'Automatically assign every document a unique QR code encoding only its route (/document/:docId), enforcing full authentication and owner-approved access grants upon scanning.',
    },
  ]);

  // =========================================================================
  // PAGE 3: SECTION 2 (PROBLEM STATEMENT & STRIDE THREAT MODEL)
  // =========================================================================
  addSectionHeader('2. Problem Statement & STRIDE Threat Model Analysis', true);
  writeParagraph(
    'Before designing CipherVault, existing cloud file-sharing architectures were evaluated against common real-world failure modes. Most student and entry-level file-sharing applications fall into one of three anti-patterns: (1) storing unencrypted uploads in public or weakly scoped storage buckets, (2) embedding static symmetric keys in frontend JavaScript bundles or Firestore documents alongside ciphertext, or (3) omitting server-enforced schema validation so attackers can inject arbitrary fields or tamper with audit trails.'
  );

  addSubHeading('2.1 STRIDE Threat Modeling & Mitigations');
  drawTable({
    headers: ['Threat Category', 'Attack Scenario', 'CipherVault Mitigation Control'],
    colWidths: [34, 62, 78],
    rows: [
      [
        'Spoofing',
        'Attacker impersonates another ownerId during document upload or share creation, or registers with unverified email.',
        'Firebase Auth enforces email_verified == true; Firestore rules bind ownerId == request.auth.uid and check document ownership via get().',
      ],
      [
        'Tampering',
        'Cloud ciphertext is altered in storage, or client modifies document size/filename/audit logs maliciously.',
        'AES-256-GCM fails authentication tag check on 1-bit modification; SHA-256 mismatch flags tampering; activityLogs forbid update/delete.',
      ],
      [
        'Repudiation',
        'User denies uploading, sharing, downloading, QR-accessing, or revoking a sensitive file.',
        'Append-only /activityLogs collection records server-timestamped (request.time) immutable events with SHA-256 integrity hashes.',
      ],
      [
        'Information Disclosure',
        'Bucket exposure leaks uploaded PDFs, or attacker enumerates /users or /userKeys to harvest emails.',
        'Storage contains only AES-256-GCM .enc blobs; /users and /userKeys forbid list queries; /userKeys is keyed by SHA-256(email).',
      ],
      [
        'Denial of Service',
        'Client uploads giant payloads (>25 MB) or injects 100 KB metadata strings to exhaust quota or rules.',
        'Client + Storage rules cap ciphertexts at 25 MB; Firestore rules enforce strict string maxLength and 100 MB per-user vault quota.',
      ],
      [
        'Elevation of Privilege',
        'User sets role: "admin" on signup, flips a revoked share back to active, or escalates view-only share.',
        'Rules enforce role == "user" immutably, forbid share recipient edits, and lock status == "revoked" as terminal state.',
      ],
    ],
  });

  addSubHeading('2.2 Non-Goals & Trust Assumptions');
  writeParagraph(
    'CipherVault assumes the user\'s local browser runtime and operating system are free from active keyloggers or malicious browser extensions with DOM access during decryption. Additionally, because Web Crypto API execution requires a secure context (HTTPS or localhost), production deployments must serve the application exclusively over HTTPS.'
  );

  // =========================================================================
  // PAGE 4: SECTION 3 (SYSTEM ARCHITECTURE & VECTOR DIAGRAMS)
  // =========================================================================
  addSectionHeader('3. Zero-Trust System Architecture & Data Flows', true);
  writeParagraph(
    'CipherVault cleanly decouples user-facing workflow orchestration from cryptographic operations and cloud storage persistence. All plaintext processing stays strictly inside the Browser Client boundary, while Google Firebase services act exclusively as an authenticated ciphertext store and policy enforcement engine.'
  );

  // Drawn Architecture Diagram using jsPDF rectangles & arrows
  ensureSpace(92);
  const diagY = y;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(148, 163, 184);
  doc.roundedRect(marginX, diagY, contentWidth, 82, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 64, 175);
  doc.text('FIGURE 3.1: CIPHERVAULT ZERO-TRUST CRYPTOGRAPHIC ARCHITECTURE', marginX + 4, diagY + 6);

  // Browser Trust Boundary Box
  doc.setFillColor(239, 246, 255);
  doc.setDrawColor(59, 130, 246);
  doc.roundedRect(marginX + 5, diagY + 10, 88, 66, 2, 2, 'FD');
  doc.setFontSize(8);
  doc.setTextColor(30, 58, 138);
  doc.text('TRUSTED CLIENT BOUNDARY (Browser)', marginX + 8, diagY + 15.5);

  // Internal client boxes
  const clientBoxes = [
    { y: diagY + 19, title: 'React 19 UI + AuthContext', sub: 'Upload, Share, QR Viewer, Audit UI' },
    { y: diagY + 34, title: 'Web Crypto Engine (crypto.ts)', sub: 'SHA-256 + AES-256-GCM + RSA-OAEP' },
    { y: diagY + 49, title: 'Wrapped Keystore (IndexedDB)', sub: 'Non-extractable AES Device Key' },
  ];
  for (const box of clientBoxes) {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(147, 197, 253);
    doc.roundedRect(marginX + 9, box.y, 80, 12, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(15, 23, 42);
    doc.text(box.title, marginX + 12, box.y + 4.8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(71, 85, 105);
    doc.text(box.sub, marginX + 12, box.y + 9.2);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(21, 128, 61);
  doc.text('Plaintext & Raw DEKs never leave this zone', marginX + 9, diagY + 68);

  // Arrows between Browser and Cloud
  doc.setDrawColor(37, 99, 235);
  doc.setLineWidth(0.6);
  doc.line(marginX + 93, diagY + 26, marginX + 106, diagY + 26);
  doc.line(marginX + 93, diagY + 46, marginX + 106, diagY + 46);
  doc.line(marginX + 93, diagY + 64, marginX + 106, diagY + 64);

  // Cloud Untrusted Boxes
  const cloudBoxes = [
    { y: diagY + 14, title: 'Firebase Authentication', sub: 'Email/Password, Google OAuth, Email Verified JWT' },
    { y: diagY + 34, title: 'Cloud Firestore + Rules', sub: '9 Collections, Wrapped DEKs, Shares, Audit Logs' },
    { y: diagY + 54, title: 'Firebase Storage + Rules', sub: '/encrypted_documents/{uid}/{docId}.enc (Ciphertext)' },
  ];
  for (const box of cloudBoxes) {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(100, 116, 139);
    doc.roundedRect(marginX + 106, box.y, 63, 17, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(15, 23, 42);
    doc.text(box.title, marginX + 109, box.y + 5.8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.1);
    doc.setTextColor(71, 85, 105);
    const subLines = doc.splitTextToSize(box.sub, 57) as string[];
    doc.text(subLines, marginX + 109, box.y + 10.5);
  }

  y = diagY + 88;

  addSubHeading('3.1 Nine-Stage Encrypted Upload Pipeline');
  writeParagraph(
    'The uploadEncryptedDocument() orchestrator in src/services/vaultService.ts executes nine deterministic stages with real-time progress updates, timeout watchdogs, and transactional rollback:'
  );
  writeCodeBlock('UPLOAD SEQUENCE: CLIENT -> CRYPTO -> FIREBASE STORAGE -> FIRESTORE -> QR', [
    '1. Session & Auth Check : Verify firebaseUser.emailVerified == true and refresh ID token.',
    '2. Input Validation     : Enforce PDF/DOC/DOCX/TXT/JPG/PNG, <= 25 MB (minus 16B GCM tag), 100 MB quota.',
    '3. Buffer & Digest      : Read File.arrayBuffer() in memory -> compute 64-char SHA-256 hex digest.',
    '4. Symmetric Seal       : Generate random 256-bit DEK + 96-bit IV -> encrypt with AES-256-GCM.',
    '5. Asymmetric Wrap      : Wrap DEK using owner RSA-OAEP-2048 SPKI public key.',
    '6. Bucket Preflight     : Probe Storage bucket REST endpoint (detects unprovisioned 404 in <1s).',
    '7. Resumable Upload     : Stream application/octet-stream .enc Blob with 20s stall watchdog.',
    '8. Atomic Firestore     : writeBatch() writes /documents, /documentOwners, and /users quota.',
    '9. QR Generation        : Generate unique QR data URL encoding /document/{docId} for quick sharing.',
  ]);

  // =========================================================================
  // PAGE 5: SECTION 4 (CRYPTOGRAPHIC DESIGN & KEY MANAGEMENT)
  // =========================================================================
  addSectionHeader('4. Cryptographic Design & Key Management', true);
  writeParagraph(
    'CipherVault relies exclusively on vetted, FIPS-aligned cryptographic algorithms exposed natively by browser C++/Rust implementations via window.crypto.subtle (src/lib/crypto.ts). No custom cipher implementations or third-party JavaScript encryption polyfills are used, eliminating side-channel timing risks common in pure-JS crypto code.'
  );

  drawTable({
    headers: ['Layer', 'Algorithm & Parameters', 'Key Lifecycle & Security Guarantee'],
    colWidths: [34, 60, 80],
    rows: [
      [
        'Symmetric Content Cipher',
        'AES-256-GCM (256-bit key, 96-bit IV, 128-bit authentication tag)',
        'Generated via subtle.generateKey({ name: "AES-GCM", length: 256 }). Fresh 12-byte IV via crypto.getRandomValues guarantees semantic security.',
      ],
      [
        'Integrity & Identity Hash',
        'SHA-256 (256-bit digest, 64 lowercase hex characters)',
        'Hashes plaintext ArrayBuffer pre-encryption and post-decryption; hashes lowercase recipient email for zero-PII directory lookup.',
      ],
      [
        'Asymmetric Key Wrapping',
        'RSA-OAEP-2048 (Modulus 2048, e=65537, SHA-256 hash)',
        'Each user generates an RSA keypair locally. subtle.wrapKey("raw", dek, recipientPubKey) encrypts the 32-byte DEK per recipient.',
      ],
      [
        'Local Browser Keystore',
        'IndexedDB + Non-Extractable AES-256-GCM Wrapping Key',
        'RSA private key is wrapped via subtle.wrapKey("pkcs8") under a non-extractable (extractable: false) CryptoKey persisted in IndexedDB.',
      ],
      [
        'Cloud Passphrase Backup',
        'PBKDF2-SHA256 (100,000 iterations, 16-byte salt) + AES-256-GCM',
        'Enables multi-device recovery via /userKeyBackups/{uid}. Cloud only stores ciphertext; passphrase never leaves the browser.',
      ],
    ],
  });

  addSubHeading('4.1 Why Hybrid Envelope Encryption?');
  writeParagraph(
    'Asymmetric algorithms like RSA-OAEP-2048 cannot encrypt arbitrary megabyte-sized files directly due to mathematical block-size limits (roughly 190 bytes with SHA-256 OAEP padding) and high CPU latency. Conversely, pure symmetric encryption makes multi-user sharing difficult without distributing a single shared secret. CipherVault combines both: fast symmetric AES-256-GCM encrypts the document payload (up to 25 MB), while RSA-OAEP-2048 wraps only the tiny 256-bit (32-byte) Data Encryption Key. Sharing a 20 MB PDF with a colleague requires only unwrapping the 32-byte DEK in memory and re-wrapping it with the colleague\'s public key—no ciphertext re-upload is ever needed.'
  );

  addSubHeading('4.2 Wrapped IndexedDB Keystore vs. localStorage');
  writeParagraph(
    'A widespread vulnerability in client-side crypto demos is exporting the user\'s RSA private key as raw PEM or JWK plaintext into browser localStorage, where any script or synchronous inspector can read it trivially. In src/lib/keystore.ts, CipherVault generates an IndexedDB-backed AES-256-GCM device wrapping key with extractable: false. Even if an attacker inspects the IndexedDB object store, the raw key bytes of the wrapping key cannot be exported by JavaScript, and the RSA private key is stored strictly as a wrapped ciphertext blob accompanied by a random 96-bit IV.'
  );

  // =========================================================================
  // PAGE 6: SECTION 4 CONTINUED (DECRYPTION & KEY BACKUP PROTOCOLS)
  // =========================================================================
  addSubHeading('4.3 Decryption & Integrity Verification Protocol');
  writeCodeBlock('DECRYPTION SEQUENCE: CIPHERTEXT -> RSA UNWRAP -> AES-GCM DECRYPT -> SHA-256 CHECK', [
    '1. Fetch Ciphertext  : Download .enc binary via Firebase Storage getBytes() (or authenticated URL).',
    '2. Unwrap DEK        : subtle.unwrapKey("raw", wrappedDekBytes, localRsaPrivateKey, AES-GCM-256).',
    '3. Authenticated Dec : subtle.decrypt({ name: "AES-GCM", iv, tagLength: 128 }, dek, ciphertext).',
    '   -> Throws OperationError immediately if key is wrong, IV differs, or 128-bit GCM tag fails.',
    '4. Hash Recompute    : subtle.digest("SHA-256", plaintextBuffer) -> hex string.',
    '5. Integrity Compare : Verify computedSha256 === storedDocument.sha256Hash.',
    '6. Immutable Audit   : Log "verify" or "download" event to /activityLogs with integrityHash.',
  ]);

  addSubHeading('4.4 Multi-Device Key Backup & Portability');
  writeParagraph(
    'Because the non-extractable local device key is bound to the user\'s browser profile, signing in on a second laptop or clearing browser storage would otherwise prevent decrypting previously uploaded documents. CipherVault solves this cleanly through two optional encrypted recovery paths in SettingsPage.tsx:'
  );
  writeBullets([
    {
      lead: 'Encrypted Cloud Backup (/userKeyBackups/{uid})',
      body: 'Derives a 256-bit wrapping key from a user-chosen passphrase using PBKDF2-SHA256 with 100,000 iterations and a 128-bit random salt, then wraps the PKCS#8 RSA private key with AES-256-GCM before uploading to Firestore.',
    },
    {
      lead: 'Portable Encrypted JSON Export (ciphervault-pbkdf2-aes256gcm-v1)',
      body: 'Exports the same PBKDF2 + AES-GCM encrypted key bundle as a local backup file. Plaintext key exports are intentionally forbidden.',
    },
  ]);

  // =========================================================================
  // PAGE 7: SECTION 5 (DATABASE SCHEMA & ZERO-TRUST SECURITY RULES)
  // =========================================================================
  addSectionHeader('5. Cloud Database Schema & Hardened Security Rules', true);
  writeParagraph(
    'Client-side encryption protects confidentiality at rest, but backend authorization rules remain essential to prevent unauthorized metadata writes, storage quota abuse, share hijacking, or audit log deletion. CipherVault\'s firestore.rules (455 lines) and storage.rules (32 lines) follow a strict Default-Deny architecture verified with @firebase/eslint-plugin-security-rules.'
  );

  drawTable({
    headers: ['Collection / Path', 'Doc ID Format', 'Read / List Policy', 'Write & Immutability Constraints'],
    colWidths: [38, 28, 42, 66],
    rows: [
      [
        '/users/{userId}',
        'Auth uid',
        'get: owner only; list: false',
        'Verified create/update; role fixed to "user"; only profile fields or storageUsedBytes mutable.',
      ],
      [
        '/userKeys/{emailHash}',
        '64-hex SHA-256',
        'get: verified user; list: false',
        'Prevents email enumeration; uid immutable and locked to request.auth.uid.',
      ],
      [
        '/userKeyBackups/{userId}',
        'Auth uid',
        'get: owner only; list: false',
        'iterations in [100000, 1000000]; stores only passphrase-wrapped private key.',
      ],
      [
        '/documents/{docId}',
        'doc_* regex',
        'get/list: ownerId == auth.uid',
        'Strict hasAll/hasOnly (19 fields); size <= 25 MB; qrPath == "/document/" + docId; rename-only update.',
      ],
      [
        '/documentOwners/{docId}',
        'doc_* regex',
        'get: verified user; list: false',
        'Zero-PII pointer (docId, ownerId) enabling unauthorized QR scanners to request access safely.',
      ],
      [
        '/accessRequests/{id}',
        'req_* regex',
        'get/list: owner or requester',
        'Validates referenced doc exists & matches ownerId; owner may transition pending -> approved/denied.',
      ],
      [
        '/shares/{shareId}',
        'share_* regex',
        'get/list: owner or recipient',
        'Owner must own target document; revoking wipes wrappedDekForRecipient and locks terminal state.',
      ],
      [
        '/notifications/{id}',
        'notif_* regex',
        'get/list: recipientId == auth.uid',
        'Created by verified document owner; recipient can only toggle read field.',
      ],
      [
        '/activityLogs/{logId}',
        'log_* regex',
        'get/list: userId == auth.uid',
        'Append-only audit trail; allow update, delete: if false.',
      ],
      [
        'Storage: /encrypted_documents/{uid}/{file}',
        'doc_*.enc',
        'read: verified user',
        'write/delete: verified owner only; contentType == application/octet-stream; 1 B to 25 MB.',
      ],
    ],
  });

  // =========================================================================
  // PAGE 8: SECTION 5 CONTINUED (EIGHT PILLARS) & SECTION 6 (QR WORKFLOW)
  // =========================================================================
  addSubHeading('5.1 The Eight Pillars of Hardened Firestore Rules');
  writeBullets([
    {
      lead: '1. Global Default-Deny Safety Net',
      body: 'match /{document=**} { allow read, write: if false; } explicitly denies every unmatched path.',
    },
    {
      lead: '2. Complete Schema Whitelisting',
      body: 'Every collection has a dedicated validator function enforcing exact field membership via both keys().hasAll([...]) and keys().hasOnly([...]), blocking shadow fields.',
    },
    {
      lead: '3. Path Variable & ID Hardening',
      body: 'isValidId() enforces regex ^[a-zA-Z0-9_\\-]+$ (1–128 chars), defeating path traversal or wildcard injection.',
    },
    {
      lead: '4. Email-Verified Write Gate',
      body: 'isVerifiedUser() requires request.auth != null && request.auth.token.email_verified == true for all database and Storage mutations.',
    },
    {
      lead: '5. Server-Validated Timestamps & Field Diffs',
      body: 'Creation rules require createdAt == request.time, and updates verify incoming().diff(existing()).affectedKeys().hasOnly([...]) so immutable fields cannot be altered.',
    },
    {
      lead: '6. Terminal-State Share Revocation',
      body: 'Shares can only update when existing().status == "active". Once set to "revoked" with wrappedDekForRecipient == "", no subsequent update can reactivate the share.',
    },
  ]);

  addSectionHeader('6. QR-Based Document Access & Sharing Lifecycle');
  writeParagraph(
    'CipherVault integrates an automatic QR-code document access system that improves usability for academic demonstrations and cross-device access without weakening zero-trust boundaries. Every uploaded document automatically generates a QR code pointing to {origin}/document/{docId}. Crucially, the QR image encodes zero cryptographic secrets—no AES key, no IV, no SHA-256 hash, and no Firebase Storage URL.'
  );

  writeCodeBlock('QR SCANNING RESOLUTION STATE MACHINE (/document/:docId)', [
    'Scan QR Code -> Browser opens /document/{docId}',
    '  |-- [Unauthenticated] -> Redirect saved in sessionStorage -> /login -> auto-returns after auth',
    '  |-- [Signed In: Owner] -> Fetches /documents/{docId} -> Decrypts & verifies SHA-256 -> Preview/Download',
    '  |-- [Signed In: Active Share] -> Fetches /shares -> Unwraps DEK -> Enforces view vs download policy',
    '  |-- [Signed In: Revoked Share] -> Access Blocked banner; download/preview disabled',
    '  +-- [Signed In: Unauthorized] -> Reads only /documentOwners/{docId} (zero filename/key leak)',
    '        -> Submits Request Access -> Owner approves in Share Documents -> RSA re-wraps DEK!',
  ]);

  // =========================================================================
  // PAGE 9: SECTION 7 (SOFTWARE ARCHITECTURE & MODULES)
  // =========================================================================
  addSectionHeader('7. Software Module Architecture & Technology Stack', true);
  writeParagraph(
    'The codebase is structured into modular TypeScript layers separating React presentation pages, reusable cryptographic modals, cloud service orchestrators, and core cryptographic primitives.'
  );

  drawTable({
    headers: ['Module Path', 'Responsibility', 'Key Exported APIs / Components'],
    colWidths: [48, 60, 66],
    rows: [
      [
        'src/lib/firebase.ts',
        'Single FirebaseApp bootstrap, long-polling Firestore, Storage diagnostics & error mapping',
        'auth, db, storage, testConnection(), checkStorageBucketStatus(), handleFirestoreError()',
      ],
      [
        'src/lib/crypto.ts',
        'Native W3C Web Crypto API symmetric, asymmetric, hashing & PBKDF2 primitives',
        'encryptFileAesGcm(), decryptFileAesGcm(), generateRsaKeyPair(), wrapAesKeyWithRsa(), sha256Hex()',
      ],
      [
        'src/lib/keystore.ts',
        'IndexedDB wrapped private-key persistence using non-extractable device AES key',
        'saveLocalKeyMaterial(), getLocalKeyMaterial(), clearLocalKeyMaterial()',
      ],
      [
        'src/lib/caseStudyPdf.ts',
        'Client & Node academic Case Study Report PDF generator using jsPDF',
        'createCaseStudyPdfDoc(), downloadCaseStudyReportPdf()',
      ],
      [
        'src/services/vaultService.ts',
        'Upload pipeline, retry recovery, decryption, sharing, revocation, QR resolution & logs',
        'uploadEncryptedDocument(), decryptAndVerifyDocument(), shareDocumentWithUser(), revokeShare()',
      ],
      [
        'src/context/AuthContext.tsx',
        'Auth session lifecycle, email verification gate, RSA key init, real-time subscriptions',
        'AuthProvider, useAuth(), registerWithEmail(), loginWithGoogle(), unlockBackupWithPassphrase()',
      ],
      [
        'src/pages/DashboardPage.tsx & MyDocumentsPage.tsx',
        'Drag-and-drop upload UI, search/filter/sort, Grid & List views, rename/delete, QR trigger',
        'DashboardPage, MyDocumentsPage (4-stage upload progress + Retry Upload / Metadata)',
      ],
      [
        'src/pages/ShareDocumentsPage.tsx & SharedWithMePage.tsx',
        'Recipient key lookup, permission selection, revocation confirmation, incoming requests',
        'ShareDocumentsPage, SharedWithMePage',
      ],
      [
        'src/pages/DocumentDetailsPage.tsx & components/QrCodeModal.tsx',
        'QR PNG download/print, copy link, authenticated QR resolution & access request UI',
        'DocumentDetailsPage, QrCodeModal, DocumentPreviewModal',
      ],
      [
        'src/pages/SecurityCenterPage.tsx & ActivityLogsPage.tsx',
        'Live SHA-256 integrity audit runner, immutable audit table, CSV export, Case Study PDF',
        'SecurityCenterPage, ActivityLogsPage',
      ],
    ],
  });

  // =========================================================================
  // PAGE 10: SECTION 8 (ADVERSARIAL SECURITY TESTING - DIRTY DOZEN)
  // =========================================================================
  addSectionHeader('8. Adversarial Security Rules Testing ("The Dirty Dozen")', true);
  writeParagraph(
    'Security rules cannot be trusted through optimistic happy-path testing alone. Following a payload-first security test specification (security_spec.md and firestore.rules.test.ts), CipherVault validates 12 adversarial payloads designed to break authorization, schema boundaries, and audit integrity. Every test case below is required to fail with PERMISSION_DENIED:'
  );

  drawTable({
    headers: ['#', 'Attack Vector', 'Malicious Payload / Action', 'Enforced Defense'],
    colWidths: [10, 40, 68, 56],
    rows: [
      ['01', 'Unauthenticated Read', 'Anonymous client executes get(/documents/doc_1)', 'isSignedIn() rejects null auth'],
      ['02', 'Unverified Email Write', 'Signed-in user (email_verified: false) creates document', 'isVerifiedUser() blocks unverified accounts'],
      ['03', 'Role Escalation', 'Signup writes /users/{uid} with role: "admin"', 'isValidUserProfile enforces role == "user"'],
      ['04', 'Ghost Shadow Field', 'Create /documents/doc_1 with extra isApproved: true', 'keys().hasOnly([...]) rejects unknown fields'],
      ['05', 'Identity Spoofing', 'User A creates /documents/doc_1 with ownerId: "user_B"', 'incoming().ownerId == request.auth.uid'],
      ['06', 'Path ID Poisoning', 'Write /documents/invalid..id$$ or >128 char docId', 'isValidId() enforces ^[a-zA-Z0-9_\\-]+$'],
      ['07', 'PII Enumeration', 'User A runs list query on /users or /userKeys', 'allow list: if false on both collections'],
      ['08', 'Timestamp Forgery', 'Client backdates createdAt to past year on create', 'incoming().createdAt == request.time'],
      ['09', 'Hijacked Share', 'User B creates /shares/s1 pointing to User A\'s docId', 'get(/documents/docId).data.ownerId check'],
      ['10', 'Revocation Bypass', 'Owner flips revoked share back to status: "active"', 'update requires existing().status == "active"'],
      ['11', 'Payload Poisoning', 'Rename document with 10 KB string or integer fileName', 'fileName is string && size() <= 255'],
      ['12', 'Audit Log Tampering', 'User attempts update or delete on /activityLogs/{id}', 'allow update, delete: if false'],
    ],
  });

  // =========================================================================
  // PAGE 11: SECTION 9 (REAL-WORLD DEPLOYMENT CASE STUDY)
  // =========================================================================
  addSectionHeader('9. Cloud Deployment Case Study: Diagnostics & Fixes', true);
  writeParagraph(
    'Real-world cloud integration revealed two infrastructure failure modes not visible in local-only mocks. Analyzing and fixing both issues strengthened CipherVault\'s resilience and diagnostic clarity without relaxing any security invariant.'
  );

  addSubHeading('9.1 Case Study A: Firestore WebChannel Offline Error ([code=unavailable])');
  writeParagraph(
    'Symptom: On initial browser boot inside cloud preview iframes, Cloud Firestore logged "@firebase/firestore: Could not reach Cloud Firestore backend ... [code=unavailable]" and failed ensureUserKeypairAndProfile() with "Failed to get document because the client is offline" on /users/{uid}.'
  );
  writeParagraph(
    'Root Cause & Resolution: Direct HTTP verification confirmed the named Firestore database ("' +
      databaseId +
      '") was live and reachable, meaning the default WebChannel streaming transport was being interrupted by network/proxy conditions during boot. In src/lib/firebase.ts, Firestore was reconfigured with initializeFirestore(app, { experimentalAutoDetectLongPolling: true }, databaseId) so the SDK automatically falls back to HTTP long-polling. Additionally, testConnection() retries once after 1200 ms on transient startup offline signals, and vaultService.ts uses getDocWithTransientRetry() (exponential backoff on unavailable errors, immediate fail-fast on permission-denied) paired with a 3-second recovery timer in AuthContext.tsx.'
  );

  addSubHeading('9.2 Case Study B: Firebase Storage HTTP 404 & 42% Upload Stall');
  writeParagraph(
    'Symptom: Document uploads previously stalled indefinitely at 42% ("Uploading encrypted ciphertext to Firebase Storage") and failed against bucket "' +
      bucketName +
      '".'
  );
  writeParagraph(
    'Root Cause & Resolution: Live REST probes against Google Cloud Storage and Firebase Storage returned HTTP 404 ("The specified bucket does not exist") for both ' +
      bucketName +
      ' and ' +
      projectId +
      '.appspot.com, confirming Firebase Storage had not yet been provisioned in Firebase Console -> Build -> Storage -> Get started. Meanwhile, the Firebase Storage JS SDK\'s default 10-minute retry backoff kept the UI spinner frozen at the initial upload percentage. To fix this cleanly: (1) all Firebase services were bound to a single shared FirebaseApp with maxUploadRetryTime lowered to 15,000 ms; (2) uploadEncryptedDocument() executes a 5-second REST preflight probe that detects unprovisioned 404 buckets immediately; (3) hardcoded intermediate progress was replaced by real snapshot.bytesTransferred / totalBytes progress; (4) a 20-second stall watchdog cancels stalled tasks and resets UI spinners in finally; and (5) if Firestore metadata commit fails after upload, Storage ciphertext is automatically rolled back via deleteObject().'
  );

  // =========================================================================
  // PAGE 12: SECTION 10 (LIMITATIONS, FUTURE SCOPE, REFERENCES & CONCLUSION)
  // =========================================================================
  addSectionHeader('10. Limitations, Future Scope & Conclusion', true);

  addSubHeading('10.1 Current Architectural Limitations');
  writeBullets([
    {
      lead: 'Recipient Initialization Prerequisite',
      body: 'Because RSA-OAEP-2048 keypairs are generated locally in the user\'s browser, a recipient must sign in and verify their email at least once before an owner can wrap and share a document key with them.',
    },
    {
      lead: 'Single-Buffer Browser Memory Ceiling',
      body: 'Encrypting files as a contiguous ArrayBuffer in memory restricts maximum document size to 25 MB; multi-hundred-megabyte files would require chunked streaming AEAD encryption.',
    },
    {
      lead: 'Cloud Storage Provisioning Dependency',
      body: 'While Firebase Authentication and Cloud Firestore operate immediately, Firebase Storage requires explicit project bucket creation in Firebase Console (Blaze billing plan for newer *.firebasestorage.app buckets) and manual rule publishing.',
    },
    {
      lead: 'Client Screen-Capture Boundary',
      body: 'View Only mode disables download buttons and PDF download toolbars inside the UI, but any client-side decryption environment cannot prevent physical OS-level screenshots once plaintext is rendered on screen.',
    },
  ]);

  addSubHeading('10.2 Future Enhancements');
  writeBullets([
    {
      lead: 'Streaming Chunked AES-256-GCM',
      body: 'Encrypt large files (>100 MB) in 4 MB authenticated chunks using Web Streams and sequentially indexed IV counters.',
    },
    {
      lead: 'Time-Bounded Ephemeral Shares (TTL)',
      body: 'Attach expiration timestamps enforced by scheduled Cloud Functions that automatically transition expired shares to revoked state.',
    },
    {
      lead: 'Hardware WebAuthn / FIDO2 Key Wrapping',
      body: 'Bind local keystore unlocking to hardware passkeys or biometric authenticators via WebAuthn PRF extensions.',
    },
  ]);

  addSubHeading('10.3 Conclusion & Technical References');
  writeParagraph(
    'CipherVault demonstrates that production-grade cybersecurity principles—zero-trust client-side encryption, authenticated encryption with unique nonces, hybrid RSA envelope key sharing, immutable audit logging, and declarative server-side rules—can be integrated seamlessly into an approachable modern cloud document management interface.'
  );
  writeParagraph(
    'References: (1) NIST SP 800-38D Recommendation for Block Cipher Modes of Operation: Galois/Counter Mode (GCM); (2) RFC 8017 PKCS #1: RSA Cryptography Specifications (RSAES-OAEP); (3) W3C Web Cryptography API Specification; (4) NIST FIPS 180-4 Secure Hash Standard (SHA-256); (5) Google Firebase Security Rules & Cloud Firestore Documentation.',
    9.0,
    4.6,
    [71, 85, 105]
  );

  // =========================================================================
  // RUNNING HEADER & FOOTER WITH PAGE NUMBERS ON EVERY PAGE
  // =========================================================================
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    if (i > 1) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(148, 163, 184);
      doc.text('CipherVault — Cybersecurity Case Study Report', marginX, 11);
      doc.text(`Project: ${projectId}`, pageWidth - marginX, 11, { align: 'right' });
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.25);
      doc.line(marginX, 13.5, pageWidth - marginX, 13.5);
    }

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'CipherVault — Cloud-Based Secure Document Sharing System',
      marginX,
      pageHeight - 8
    );
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - marginX, pageHeight - 8, {
      align: 'right',
    });
  }

  return doc;
}

export function downloadCaseStudyReportPdf(metrics?: CaseStudyPdfMetrics): void {
  const doc = createCaseStudyPdfDoc(metrics);
  doc.save('CipherVault_Case_Study_Report.pdf');
}
