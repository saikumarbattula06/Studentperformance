import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import {
  AttemptStatus,
  Difficulty,
  MaterialType,
  PrismaClient,
  QuestionSource,
  QuestionStatus,
  Role,
} from '@prisma/client';
import bcrypt from 'bcryptjs';
import { getStudentDashboard } from '../src/server/lib/analytics';
import { ensureDefaultAchievements } from '../src/server/lib/notifications';
import { backfillQuestionBankMetadata, normalizeText } from '../src/server/lib/questionBank';

const prisma = new PrismaClient();

interface SeedUserSpec {
  key: string;
  name: string;
  email: string;
  password: string;
  role: Role;
}

interface SeedTopicSpec {
  key: string;
  title: string;
  description: string;
  orderIndex: number;
  materials: Array<{
    key: string;
    title: string;
    type: MaterialType;
    content?: string;
    url?: string;
  }>;
  questions: Array<{
    key: string;
    prompt: string;
    options: [string, string, string, string];
    correctIndex: number;
    explanation: string;
    difficulty: Difficulty;
    source: QuestionSource;
    status: QuestionStatus;
  }>;
}

const seedPasswordAdmin = process.env.SEED_ADMIN_PASSWORD || 'Admin@12345';
const seedPasswordInstructor = process.env.SEED_INSTRUCTOR_PASSWORD || 'Instructor@12345';
const seedPasswordStudent = process.env.SEED_STUDENT_PASSWORD || 'Student@12345';

const usersSpec: SeedUserSpec[] = [
  {
    key: 'admin',
    name: 'System Admin',
    email: (process.env.SEED_ADMIN_EMAIL || 'admin@learnpulse.test').trim().toLowerCase(),
    password: seedPasswordAdmin,
    role: Role.ADMIN,
  },
  {
    key: 'inst1',
    name: 'Dr. Elena Vance',
    email: (process.env.SEED_INSTRUCTOR_EMAIL || 'instructor@learnpulse.test').trim().toLowerCase(),
    password: seedPasswordInstructor,
    role: Role.INSTRUCTOR,
  },
  {
    key: 'inst2',
    name: 'Prof. Marcus Chen',
    email: 'marcus.chen@learnpulse.test',
    password: seedPasswordInstructor,
    role: Role.INSTRUCTOR,
  },
  {
    key: 'stud1',
    name: 'Aarav Sharma',
    email: (process.env.SEED_STUDENT_EMAIL || 'student@learnpulse.test').trim().toLowerCase(),
    password: seedPasswordStudent,
    role: Role.STUDENT,
  },
  {
    key: 'stud2',
    name: 'Maya Patel',
    email: 'maya.patel@learnpulse.test',
    password: seedPasswordStudent,
    role: Role.STUDENT,
  },
  {
    key: 'stud3',
    name: "Liam O'Connor",
    email: 'liam.oconnor@learnpulse.test',
    password: seedPasswordStudent,
    role: Role.STUDENT,
  },
  {
    key: 'stud4',
    name: 'Sophia Lin',
    email: 'sophia.lin@learnpulse.test',
    password: seedPasswordStudent,
    role: Role.STUDENT,
  },
  {
    key: 'stud5',
    name: 'Noah Williams',
    email: 'noah.williams@learnpulse.test',
    password: seedPasswordStudent,
    role: Role.STUDENT,
  },
];

const coursesSpec: Array<{
  code: string;
  title: string;
  description: string;
  instructorKey: string;
  studentKeys: string[];
  topics: SeedTopicSpec[];
}> = [
  {
    code: 'CS201',
    title: 'Data Structures & Algorithms',
    description: 'Core algorithmic thinking, asymptotic analysis, trees, sorting, and graph algorithms.',
    instructorKey: 'inst1',
    studentKeys: ['stud1', 'stud2', 'stud3', 'stud4'],
    topics: [
      {
        key: 'cs201-complexity',
        title: 'Complexity & Searching',
        description: 'Big-O notation, binary search invariants, and amortized analysis.',
        orderIndex: 0,
        materials: [
          {
            key: 'cs201-complexity-notes',
            title: 'Asymptotic Analysis & Binary Search Notes',
            type: MaterialType.TEXT,
            content:
              'Big-O describes the upper bound of growth rate as input size n approaches infinity. Binary search requires a sorted array and halves the remaining search interval on every comparison, yielding O(log n) worst-case time complexity and O(1) iterative space complexity.',
          },
          {
            key: 'cs201-complexity-link',
            title: 'Big-O Cheat Sheet Reference',
            type: MaterialType.LINK,
            url: 'https://www.bigocheatsheet.com/',
          },
        ],
        questions: [
          {
            key: 'cs201-q-bs1',
            prompt: 'What is the worst-case time complexity of binary search on a sorted array of size n?',
            options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
            correctIndex: 1,
            explanation: 'Each comparison eliminates half of the remaining search interval.',
            difficulty: Difficulty.EASY,
            source: QuestionSource.MANUAL,
            status: QuestionStatus.APPROVED,
          },
          {
            key: 'cs201-q-bs2',
            prompt: 'Which precondition must hold before applying binary search to an array?',
            options: ['Elements are unique', 'Array length is a power of 2', 'Array is sorted', 'Array contains only integers'],
            correctIndex: 2,
            explanation: 'Ordering allows discarding one half of the search range with certainty.',
            difficulty: Difficulty.EASY,
            source: QuestionSource.AI,
            status: QuestionStatus.APPROVED,
          },
          {
            key: 'cs201-q-bs3',
            prompt: 'What is the space complexity of an iterative binary search implementation?',
            options: ['O(1)', 'O(log n)', 'O(n)', 'O(n^2)'],
            correctIndex: 0,
            explanation: 'Iterative binary search uses only a constant number of index pointers.',
            difficulty: Difficulty.MEDIUM,
            source: QuestionSource.AI,
            status: QuestionStatus.DRAFT,
          },
        ],
      },
      {
        key: 'cs201-sorting',
        title: 'Sorting Algorithms',
        description: 'Comparison sorts, divide-and-conquer, stability, and memory trade-offs.',
        orderIndex: 1,
        materials: [
          {
            key: 'cs201-sorting-notes',
            title: 'Merge Sort vs Quick Sort Summary',
            type: MaterialType.TEXT,
            content:
              'Merge sort guarantees O(n log n) worst-case runtime and is stable, at the cost of O(n) auxiliary space. Quick sort runs in O(n log n) average time in-place, but can degrade to O(n^2) with consistently poor pivots and is not stable by default.',
          },
          {
            key: 'cs201-sorting-link',
            title: 'Visualizing Sorting Algorithms',
            type: MaterialType.LINK,
            url: 'https://visualgo.net/en/sorting',
          },
        ],
        questions: [
          {
            key: 'cs201-q-sort1',
            prompt: 'Which sorting algorithm guarantees O(n log n) worst-case time complexity and is stable?',
            options: ['Quick sort', 'Heap sort', 'Merge sort', 'Selection sort'],
            correctIndex: 2,
            explanation: 'Merge sort divides evenly and merges preserving relative order of equal keys.',
            difficulty: Difficulty.MEDIUM,
            source: QuestionSource.MANUAL,
            status: QuestionStatus.APPROVED,
          },
          {
            key: 'cs201-q-sort2',
            prompt: 'What is the worst-case time complexity of naive quick sort with poor pivot choices?',
            options: ['O(n)', 'O(n log n)', 'O(n^2)', 'O(2^n)'],
            correctIndex: 2,
            explanation: 'Unbalanced partitions of size n-1 and 0 yield quadratic runtime.',
            difficulty: Difficulty.MEDIUM,
            source: QuestionSource.AI,
            status: QuestionStatus.APPROVED,
          },
          {
            key: 'cs201-q-sort3',
            prompt: 'Which algorithm has O(1) best-case swaps when checking an already sorted list?',
            options: ['Merge sort', 'Heap sort', 'Insertion sort', 'Radix sort'],
            correctIndex: 2,
            explanation: 'Insertion sort performs no shifts when every element is already >= its predecessor.',
            difficulty: Difficulty.HARD,
            source: QuestionSource.AI,
            status: QuestionStatus.REJECTED,
          },
        ],
      },
      {
        key: 'cs201-graphs',
        title: 'Trees & Graph Traversal',
        description: 'BFS, DFS, shortest paths, spanning trees, and cycle detection.',
        orderIndex: 2,
        materials: [
          {
            key: 'cs201-graphs-notes',
            title: 'BFS, DFS, and Shortest Path Basics',
            type: MaterialType.TEXT,
            content:
              'Breadth-First Search (BFS) uses a queue and finds shortest paths in unweighted graphs in O(V + E) time. Depth-First Search (DFS) uses a stack or recursion and excels at topological sorting and cycle detection. Dijkstra computes shortest paths when edge weights are non-negative.',
          },
        ],
        questions: [
          {
            key: 'cs201-q-gr1',
            prompt: 'Which data structure drives Breadth-First Search (BFS)?',
            options: ['Stack', 'Queue', 'Min-heap', 'Union-Find'],
            correctIndex: 1,
            explanation: 'A FIFO queue visits vertices strictly in order of hop distance from the source.',
            difficulty: Difficulty.EASY,
            source: QuestionSource.MANUAL,
            status: QuestionStatus.APPROVED,
          },
          {
            key: 'cs201-q-gr2',
            prompt: 'When does Dijkstra algorithm fail to guarantee correct shortest paths?',
            options: ['Directed graphs', 'Disconnected graphs', 'Negative edge weights', 'Dense graphs'],
            correctIndex: 2,
            explanation: 'Negative weights violate the greedy assumption that finalized distances cannot shrink.',
            difficulty: Difficulty.HARD,
            source: QuestionSource.MANUAL,
            status: QuestionStatus.APPROVED,
          },
          {
            key: 'cs201-q-gr3',
            prompt: 'What is the time complexity of BFS using adjacency lists on a graph with V vertices and E edges?',
            options: ['O(V)', 'O(E)', 'O(V + E)', 'O(V * E)'],
            correctIndex: 2,
            explanation: 'Every vertex and every adjacency list entry is inspected at most once (or twice if undirected).',
            difficulty: Difficulty.MEDIUM,
            source: QuestionSource.AI,
            status: QuestionStatus.APPROVED,
          },
          {
            key: 'cs201-q-gr4',
            prompt: 'Which algorithm finds the shortest path in a graph with negative edge weights and detects negative cycles?',
            options: ['Dijkstra', 'Bellman-Ford', 'Kruskal', 'Prim'],
            correctIndex: 1,
            explanation: 'Bellman-Ford relaxes all edges V-1 times and checks one extra pass for negative cycles.',
            difficulty: Difficulty.HARD,
            source: QuestionSource.MANUAL,
            status: QuestionStatus.APPROVED,
          },
          {
            key: 'cs201-q-gr5',
            prompt: 'What is the amortized time complexity per operation of Union-Find with path compression and union by rank?',
            options: ['O(log n)', 'O(alpha(n))', 'O(n)', 'O(sqrt(n))'],
            correctIndex: 1,
            explanation: 'Inverse Ackermann alpha(n) grows so slowly it is <= 4 for all practical input sizes.',
            difficulty: Difficulty.HARD,
            source: QuestionSource.AI,
            status: QuestionStatus.APPROVED,
          },
        ],
      },
    ],
  },
  {
    code: 'CS301',
    title: 'Database Management Systems',
    description: 'Relational modeling, normalization, SQL querying, indexing, and ACID transactions.',
    instructorKey: 'inst1',
    studentKeys: ['stud1', 'stud2', 'stud5'],
    topics: [
      {
        key: 'cs301-norm',
        title: 'Normalization & Keys',
        description: 'Functional dependencies, candidate keys, 1NF, 2NF, 3NF, and BCNF.',
        orderIndex: 0,
        materials: [
          {
            key: 'cs301-norm-notes',
            title: 'Normal Forms Cheat Sheet',
            type: MaterialType.TEXT,
            content:
              '1NF removes repeating groups and enforces atomic values. 2NF removes partial dependencies on composite primary keys. 3NF removes transitive dependencies between non-key attributes. BCNF ensures every determinant is a superkey.',
          },
        ],
        questions: [
          {
            key: 'cs301-q-norm1',
            prompt: 'Which normal form eliminates transitive dependencies of non-key attributes?',
            options: ['1NF', '2NF', '3NF', 'UNF'],
            correctIndex: 2,
            explanation: 'Third Normal Form (3NF) removes non-key attributes depending on other non-key attributes.',
            difficulty: Difficulty.MEDIUM,
            source: QuestionSource.MANUAL,
            status: QuestionStatus.APPROVED,
          },
          {
            key: 'cs301-q-norm2',
            prompt: 'What does a foreign key constraint guarantee in a relational database?',
            options: ['Faster full-table scans', 'Referential integrity', 'Encrypted storage', 'Automatic sharding'],
            correctIndex: 1,
            explanation: 'Foreign keys ensure child references point to valid existing parent rows.',
            difficulty: Difficulty.EASY,
            source: QuestionSource.AI,
            status: QuestionStatus.APPROVED,
          },
        ],
      },
      {
        key: 'cs301-tx',
        title: 'Transactions & Indexing',
        description: 'ACID properties, isolation levels, B-tree indexes, and query plans.',
        orderIndex: 1,
        materials: [
          {
            key: 'cs301-tx-notes',
            title: 'ACID Properties & B-Tree Indexing',
            type: MaterialType.TEXT,
            content:
              'ACID stands for Atomicity, Consistency, Isolation, and Durability. B-tree indexes accelerate equality and range predicates, while adding slight overhead on INSERT/UPDATE/DELETE operations.',
          },
          {
            key: 'cs301-tx-link',
            title: 'PostgreSQL Documentation: Indexes',
            type: MaterialType.LINK,
            url: 'https://www.postgresql.org/docs/current/indexes.html',
          },
        ],
        questions: [
          {
            key: 'cs301-q-tx1',
            prompt: 'Which ACID property guarantees that committed changes survive a system crash?',
            options: ['Atomicity', 'Consistency', 'Isolation', 'Durability'],
            correctIndex: 3,
            explanation: 'Durability ensures committed transactions are persisted to non-volatile storage.',
            difficulty: Difficulty.EASY,
            source: QuestionSource.MANUAL,
            status: QuestionStatus.APPROVED,
          },
          {
            key: 'cs301-q-tx2',
            prompt: 'Which index structure is PostgreSQL default for equality and range queries?',
            options: ['Hash index', 'B-tree index', 'GIN index', 'BRIN index'],
            correctIndex: 1,
            explanation: 'B-tree indexes support ordered comparisons (=, <, <=, >, >=, BETWEEN).',
            difficulty: Difficulty.MEDIUM,
            source: QuestionSource.AI,
            status: QuestionStatus.APPROVED,
          },
          {
            key: 'cs301-q-tx3',
            prompt: 'Which SQL isolation level prevents dirty reads, non-repeatable reads, AND phantom reads?',
            options: ['Read Uncommitted', 'Read Committed', 'Repeatable Read', 'Serializable'],
            correctIndex: 3,
            explanation: 'Serializable guarantees outcomes equivalent to executing transactions strictly one after another.',
            difficulty: Difficulty.HARD,
            source: QuestionSource.MANUAL,
            status: QuestionStatus.APPROVED,
          },
          {
            key: 'cs301-q-tx4',
            prompt: 'In PostgreSQL MVCC, what is the primary purpose of VACUUM?',
            options: ['Encrypt table rows', 'Reclaim storage from dead tuples and prevent XID wraparound', 'Rebuild foreign keys', 'Drop unused views'],
            correctIndex: 1,
            explanation: 'MVCC keeps old row versions until no transaction needs them; VACUUM marks them reusable.',
            difficulty: Difficulty.HARD,
            source: QuestionSource.AI,
            status: QuestionStatus.APPROVED,
          },
          {
            key: 'cs301-q-tx5',
            prompt: 'Which anomaly occurs when a transaction reads uncommitted changes written by another transaction?',
            options: ['Lost update', 'Dirty read', 'Phantom read', 'Write skew'],
            correctIndex: 1,
            explanation: 'A dirty read exposes data that the writer might later roll back.',
            difficulty: Difficulty.HARD,
            source: QuestionSource.MANUAL,
            status: QuestionStatus.APPROVED,
          },
        ],
      },
    ],
  },
  {
    code: 'AI401',
    title: 'Machine Learning Foundations',
    description: 'Supervised learning, regularization, evaluation metrics, and bias-variance trade-offs.',
    instructorKey: 'inst2',
    studentKeys: ['stud3', 'stud4', 'stud5'],
    topics: [
      {
        key: 'ai401-eval',
        title: 'Model Evaluation & Generalization',
        description: 'Overfitting, underfitting, precision/recall, F1 score, and cross-validation.',
        orderIndex: 0,
        materials: [
          {
            key: 'ai401-eval-notes',
            title: 'Bias-Variance & Classification Metrics',
            type: MaterialType.TEXT,
            content:
              'Precision measures how many predicted positives are actually positive. Recall measures how many actual positives were captured. On imbalanced datasets, accuracy can mislead â€” inspect precision, recall, F1, and PR-AUC.',
          },
        ],
        questions: [
          {
            key: 'ai401-q-eval1',
            prompt: 'A model gets 99% accuracy on training data but 61% on validation data. What is happening?',
            options: ['Underfitting', 'Overfitting', 'Data leakage in validation', 'Perfect calibration'],
            correctIndex: 1,
            explanation: 'A large train-validation gap indicates memorization (high variance / overfitting).',
            difficulty: Difficulty.EASY,
            source: QuestionSource.MANUAL,
            status: QuestionStatus.APPROVED,
          },
          {
            key: 'ai401-q-eval2',
            prompt: 'Which metric is the harmonic mean of precision and recall?',
            options: ['ROC-AUC', 'RMSE', 'F1 Score', 'R-squared'],
            correctIndex: 2,
            explanation: 'F1 = 2 * (Precision * Recall) / (Precision + Recall).',
            difficulty: Difficulty.MEDIUM,
            source: QuestionSource.AI,
            status: QuestionStatus.APPROVED,
          },
          {
            key: 'ai401-q-eval3',
            prompt: 'Why is k-fold cross-validation preferred over a single holdout split on small datasets?',
            options: ['Eliminates the need for features', 'Reduces variance of the evaluation estimate', 'Guarantees 100% accuracy', 'Prevents gradient descent'],
            correctIndex: 1,
            explanation: 'Averaging across k folds uses all samples for both training and validation.',
            difficulty: Difficulty.MEDIUM,
            source: QuestionSource.AI,
            status: QuestionStatus.DRAFT,
          },
          {
            key: 'ai401-q-eval4',
            prompt: 'How does L1 (Lasso) regularization differ from L2 (Ridge) regularization?',
            options: ['L1 drives some weights strictly to zero causing sparsity', 'L2 produces sparse weights only', 'L1 prevents using gradient descent', 'L2 increases model variance'],
            correctIndex: 0,
            explanation: 'The diamond-shaped L1 constraint ball encourages exact zero coefficients (feature selection).',
            difficulty: Difficulty.HARD,
            source: QuestionSource.MANUAL,
            status: QuestionStatus.APPROVED,
          },
          {
            key: 'ai401-q-eval5',
            prompt: 'What does a ROC-AUC score of 0.5 indicate for a binary classifier?',
            options: ['Perfect separation', 'Equivalent to random guessing', '100% recall', 'Severe data leakage'],
            correctIndex: 1,
            explanation: 'An AUC of 0.5 corresponds to the diagonal chance baseline.',
            difficulty: Difficulty.HARD,
            source: QuestionSource.AI,
            status: QuestionStatus.APPROVED,
          },
        ],
      },
    ],
  },
];

async function main() {
  console.log('Seeding EduIntelligence AI demo dataset (idempotent)...');

  // 1. Users
  const usersByKey = new Map<string, { id: string; email: string; role: Role }>();
  for (const spec of usersSpec) {
    const passwordHash = await bcrypt.hash(spec.password, 10);
    const user = await prisma.user.upsert({
      where: { email: spec.email },
      update: { name: spec.name, passwordHash, role: spec.role, isActive: true },
      create: { name: spec.name, email: spec.email, passwordHash, role: spec.role, isActive: true },
      select: { id: true, email: true, role: true },
    });
    usersByKey.set(spec.key, user);
  }
  console.log(`  Users ready: ${usersByKey.size}`);

  // 2. Courses, Enrollments, Topics, Materials, Questions
  const coursesByCode = new Map<string, string>();
  const questionsByKey = new Map<string, { id: string; correctIndex: number; topicId: string }>();

  for (const cSpec of coursesSpec) {
    const instructor = usersByKey.get(cSpec.instructorKey)!;
    const course = await prisma.course.upsert({
      where: { code: cSpec.code },
      update: {
        title: cSpec.title,
        description: cSpec.description,
        instructorId: instructor.id,
        isActive: true,
      },
      create: {
        code: cSpec.code,
        title: cSpec.title,
        description: cSpec.description,
        instructorId: instructor.id,
        isActive: true,
      },
      select: { id: true, code: true },
    });
    coursesByCode.set(course.code, course.id);

    for (const sKey of cSpec.studentKeys) {
      const student = usersByKey.get(sKey)!;
      await prisma.enrollment.upsert({
        where: { studentId_courseId: { studentId: student.id, courseId: course.id } },
        update: {},
        create: { studentId: student.id, courseId: course.id },
      });
    }

    for (const tSpec of cSpec.topics) {
      const topicId = `seed-topic-${tSpec.key}`;
      const topic = await prisma.topic.upsert({
        where: { id: topicId },
        update: {
          title: tSpec.title,
          description: tSpec.description,
          orderIndex: tSpec.orderIndex,
        },
        create: {
          id: topicId,
          courseId: course.id,
          title: tSpec.title,
          description: tSpec.description,
          orderIndex: tSpec.orderIndex,
        },
        select: { id: true },
      });

      for (const mSpec of tSpec.materials) {
        const materialId = `seed-mat-${mSpec.key}`;
        await prisma.material.upsert({
          where: { id: materialId },
          update: {
            title: mSpec.title,
            type: mSpec.type,
            content: mSpec.content ?? null,
            url: mSpec.url ?? null,
          },
          create: {
            id: materialId,
            topicId: topic.id,
            title: mSpec.title,
            type: mSpec.type,
            content: mSpec.content ?? null,
            url: mSpec.url ?? null,
          },
        });
      }

      for (const qSpec of tSpec.questions) {
        const questionId = `seed-q-${qSpec.key}`;
        const q = await prisma.question.upsert({
          where: { id: questionId },
          update: {
            prompt: qSpec.prompt,
            options: qSpec.options,
            correctIndex: qSpec.correctIndex,
            explanation: qSpec.explanation,
            difficulty: qSpec.difficulty,
            source: qSpec.source,
            status: qSpec.status,
          },
          create: {
            id: questionId,
            topicId: topic.id,
            createdById: instructor.id,
            prompt: qSpec.prompt,
            options: qSpec.options,
            correctIndex: qSpec.correctIndex,
            explanation: qSpec.explanation,
            difficulty: qSpec.difficulty,
            source: qSpec.source,
            status: qSpec.status,
          },
          select: { id: true, correctIndex: true, topicId: true },
        });
        questionsByKey.set(qSpec.key, q);
      }
    }
  }
  console.log(`  Courses ready: ${coursesByCode.size} | Questions ready: ${questionsByKey.size}`);

  // 3. Assessments
  const now = Date.now();
  const daysAgo = (d: number) => new Date(now - d * 24 * 60 * 60 * 1000);

  const assessmentsSpec = [
    {
      id: 'seed-ass-cs201-midterm',
      courseCode: 'CS201',
      title: 'DSA Midterm Assessment',
      description: 'Covers complexity analysis, binary search, sorting algorithms, and BFS/DFS.',
      durationMinutes: 45,
      passingMarks: 3,
      isPublished: true,
      resultsReleased: true,
      publishedAt: daysAgo(14),
      resultsReleasedAt: daysAgo(7),
      questionKeys: [
        { key: 'cs201-q-bs1', marks: 1 },
        { key: 'cs201-q-bs2', marks: 1 },
        { key: 'cs201-q-sort1', marks: 1 },
        { key: 'cs201-q-sort2', marks: 1 },
        { key: 'cs201-q-gr1', marks: 1 },
        { key: 'cs201-q-gr2', marks: 1 },
      ],
    },
    {
      id: 'seed-ass-cs201-graphs',
      courseCode: 'CS201',
      title: 'Graph Theory Quick Check',
      description: 'Short assessment on BFS, shortest paths, and traversal complexity.',
      durationMinutes: 20,
      passingMarks: 2,
      isPublished: true,
      resultsReleased: false,
      publishedAt: daysAgo(2),
      resultsReleasedAt: null,
      questionKeys: [
        { key: 'cs201-q-gr1', marks: 1 },
        { key: 'cs201-q-gr2', marks: 1 },
        { key: 'cs201-q-gr3', marks: 1 },
      ],
    },
    {
      id: 'seed-ass-cs301-sql',
      courseCode: 'CS301',
      title: 'Normalization & Transactions Check',
      description: 'Evaluates understanding of normal forms, ACID guarantees, and indexing.',
      durationMinutes: 30,
      passingMarks: 2,
      isPublished: true,
      resultsReleased: true,
      publishedAt: daysAgo(10),
      resultsReleasedAt: daysAgo(5),
      questionKeys: [
        { key: 'cs301-q-norm1', marks: 1 },
        { key: 'cs301-q-norm2', marks: 1 },
        { key: 'cs301-q-tx1', marks: 1 },
        { key: 'cs301-q-tx2', marks: 1 },
      ],
    },
    {
      id: 'seed-ass-ai401-diag',
      courseCode: 'AI401',
      title: 'Supervised Learning Diagnostic',
      description: 'Draft diagnostic covering generalization and evaluation metrics.',
      durationMinutes: 25,
      passingMarks: 1,
      isPublished: false,
      resultsReleased: false,
      publishedAt: null,
      resultsReleasedAt: null,
      questionKeys: [
        { key: 'ai401-q-eval1', marks: 1 },
        { key: 'ai401-q-eval2', marks: 1 },
      ],
    },
  ];

  for (const aSpec of assessmentsSpec) {
    const courseId = coursesByCode.get(aSpec.courseCode)!;
    await prisma.assessment.upsert({
      where: { id: aSpec.id },
      update: {
        title: aSpec.title,
        description: aSpec.description,
        durationMinutes: aSpec.durationMinutes,
        passingMarks: aSpec.passingMarks,
        isPublished: aSpec.isPublished,
        resultsReleased: aSpec.resultsReleased,
        publishedAt: aSpec.publishedAt,
        resultsReleasedAt: aSpec.resultsReleasedAt,
      },
      create: {
        id: aSpec.id,
        courseId,
        title: aSpec.title,
        description: aSpec.description,
        durationMinutes: aSpec.durationMinutes,
        passingMarks: aSpec.passingMarks,
        isPublished: aSpec.isPublished,
        resultsReleased: aSpec.resultsReleased,
        publishedAt: aSpec.publishedAt,
        resultsReleasedAt: aSpec.resultsReleasedAt,
      },
    });

    for (let i = 0; i < aSpec.questionKeys.length; i += 1) {
      const qLink = aSpec.questionKeys[i];
      const q = questionsByKey.get(qLink.key)!;
      await prisma.assessmentQuestion.upsert({
        where: {
          assessmentId_questionId: {
            assessmentId: aSpec.id,
            questionId: q.id,
          },
        },
        update: { orderIndex: i, marks: qLink.marks },
        create: {
          assessmentId: aSpec.id,
          questionId: q.id,
          orderIndex: i,
          marks: qLink.marks,
        },
      });
    }
  }
  console.log(`  Assessments ready: ${assessmentsSpec.length}`);

  // 4. Deterministic finalized attempts (with varied student outcomes)
  async function seedAttempt(params: {
    assessmentId: string;
    studentKey: string;
    daysAgoSubmitted: number;
    passingMarks: number;
    responses: Array<{ qKey: string; selectedIndex: number | null; marks?: number }>;
  }) {
    const student = usersByKey.get(params.studentKey)!;
    const submittedAt = daysAgo(params.daysAgoSubmitted);
    const startedAt = new Date(submittedAt.getTime() - 20 * 60_000);
    const expiresAt = new Date(startedAt.getTime() + 45 * 60_000);

    let score = 0;
    let totalMarks = 0;
    const gradedAnswers = params.responses.map((r) => {
      const q = questionsByKey.get(r.qKey)!;
      const marks = r.marks ?? 1;
      totalMarks += marks;
      const isCorrect = r.selectedIndex !== null && r.selectedIndex === q.correctIndex;
      const marksAwarded = isCorrect ? marks : 0;
      score += marksAwarded;
      return { questionId: q.id, selectedIndex: r.selectedIndex, isCorrect, marksAwarded };
    });

    const percentage = totalMarks > 0 ? Math.round((score / totalMarks) * 10000) / 100 : 0;
    const passed = score >= params.passingMarks;

    const attempt = await prisma.attempt.upsert({
      where: {
        assessmentId_studentId: { assessmentId: params.assessmentId, studentId: student.id },
      },
      update: {
        status: AttemptStatus.SUBMITTED,
        startedAt,
        expiresAt,
        submittedAt,
        score,
        totalMarks,
        percentage,
        passed,
      },
      create: {
        assessmentId: params.assessmentId,
        studentId: student.id,
        status: AttemptStatus.SUBMITTED,
        startedAt,
        expiresAt,
        submittedAt,
        score,
        totalMarks,
        percentage,
        passed,
      },
      select: { id: true },
    });

    for (const ans of gradedAnswers) {
      await prisma.answer.upsert({
        where: { attemptId_questionId: { attemptId: attempt.id, questionId: ans.questionId } },
        update: {
          selectedIndex: ans.selectedIndex,
          isCorrect: ans.isCorrect,
          marksAwarded: ans.marksAwarded,
        },
        create: {
          attemptId: attempt.id,
          questionId: ans.questionId,
          selectedIndex: ans.selectedIndex,
          isCorrect: ans.isCorrect,
          marksAwarded: ans.marksAwarded,
        },
      });
    }
  }

  // CS201 Midterm (released) â€” Aarav: strong Complexity (2/2=100%), weak Sorting (0/2=0%), exact 50% Graphs (1/2=50%)
  await seedAttempt({
    assessmentId: 'seed-ass-cs201-midterm',
    studentKey: 'stud1',
    daysAgoSubmitted: 8,
    passingMarks: 3,
    responses: [
      { qKey: 'cs201-q-bs1', selectedIndex: 1 },
      { qKey: 'cs201-q-bs2', selectedIndex: 2 },
      { qKey: 'cs201-q-sort1', selectedIndex: 0 },
      { qKey: 'cs201-q-sort2', selectedIndex: 1 },
      { qKey: 'cs201-q-gr1', selectedIndex: 1 },
      { qKey: 'cs201-q-gr2', selectedIndex: 0 },
    ],
  });

  // Maya: high performer (5/6 = 83.33%)
  await seedAttempt({
    assessmentId: 'seed-ass-cs201-midterm',
    studentKey: 'stud2',
    daysAgoSubmitted: 8,
    passingMarks: 3,
    responses: [
      { qKey: 'cs201-q-bs1', selectedIndex: 1 },
      { qKey: 'cs201-q-bs2', selectedIndex: 2 },
      { qKey: 'cs201-q-sort1', selectedIndex: 2 },
      { qKey: 'cs201-q-sort2', selectedIndex: 2 },
      { qKey: 'cs201-q-gr1', selectedIndex: 1 },
      { qKey: 'cs201-q-gr2', selectedIndex: 0 },
    ],
  });

  // Liam: at-risk student (2/6 = 33.33%)
  await seedAttempt({
    assessmentId: 'seed-ass-cs201-midterm',
    studentKey: 'stud3',
    daysAgoSubmitted: 9,
    passingMarks: 3,
    responses: [
      { qKey: 'cs201-q-bs1', selectedIndex: 1 },
      { qKey: 'cs201-q-bs2', selectedIndex: 0 },
      { qKey: 'cs201-q-sort1', selectedIndex: 0 },
      { qKey: 'cs201-q-sort2', selectedIndex: 1 },
      { qKey: 'cs201-q-gr1', selectedIndex: 1 },
      { qKey: 'cs201-q-gr2', selectedIndex: 1 },
    ],
  });

  // Sophia: top performer (6/6 = 100%)
  await seedAttempt({
    assessmentId: 'seed-ass-cs201-midterm',
    studentKey: 'stud4',
    daysAgoSubmitted: 7,
    passingMarks: 3,
    responses: [
      { qKey: 'cs201-q-bs1', selectedIndex: 1 },
      { qKey: 'cs201-q-bs2', selectedIndex: 2 },
      { qKey: 'cs201-q-sort1', selectedIndex: 2 },
      { qKey: 'cs201-q-sort2', selectedIndex: 2 },
      { qKey: 'cs201-q-gr1', selectedIndex: 1 },
      { qKey: 'cs201-q-gr2', selectedIndex: 2 },
    ],
  });

  // CS201 Graph Quiz (NOT released yet â€” confirms unreleased scores stay hidden)
  await seedAttempt({
    assessmentId: 'seed-ass-cs201-graphs',
    studentKey: 'stud2',
    daysAgoSubmitted: 1,
    passingMarks: 2,
    responses: [
      { qKey: 'cs201-q-gr1', selectedIndex: 1 },
      { qKey: 'cs201-q-gr2', selectedIndex: 2 },
      { qKey: 'cs201-q-gr3', selectedIndex: 2 },
    ],
  });

  // CS301 SQL & Transactions (released)
  await seedAttempt({
    assessmentId: 'seed-ass-cs301-sql',
    studentKey: 'stud1',
    daysAgoSubmitted: 6,
    passingMarks: 2,
    responses: [
      { qKey: 'cs301-q-norm1', selectedIndex: 2 },
      { qKey: 'cs301-q-norm2', selectedIndex: 1 },
      { qKey: 'cs301-q-tx1', selectedIndex: 3 },
      { qKey: 'cs301-q-tx2', selectedIndex: 0 },
    ],
  });

  await seedAttempt({
    assessmentId: 'seed-ass-cs301-sql',
    studentKey: 'stud5',
    daysAgoSubmitted: 6,
    passingMarks: 2,
    responses: [
      { qKey: 'cs301-q-norm1', selectedIndex: 0 },
      { qKey: 'cs301-q-norm2', selectedIndex: 0 },
      { qKey: 'cs301-q-tx1', selectedIndex: 3 },
      { qKey: 'cs301-q-tx2', selectedIndex: 0 },
    ],
  });

  // 5. Refresh derived weak-topic recommendations strictly from released results
  for (const sKey of ['stud1', 'stud2', 'stud3', 'stud4', 'stud5']) {
    const student = usersByKey.get(sKey)!;
    await getStudentDashboard(student.id);
  }

  // 6. Backfill Question Bank metadata (normalizedPrompt, v1 versions, usage counts, snapshots) & seed tags
  await backfillQuestionBankMetadata();

  const tagSeeds: Array<{
    courseCode: string;
    instructorKey: string;
    name: string;
    color: string;
    questionKeys: string[];
  }> = [
    {
      courseCode: 'CS201',
      instructorKey: 'inst1',
      name: 'Big-O',
      color: 'indigo',
      questionKeys: ['cs201-q-bs1', 'cs201-q-bs3', 'cs201-q-sort1', 'cs201-q-sort2', 'cs201-q-gr3'],
    },
    {
      courseCode: 'CS201',
      instructorKey: 'inst1',
      name: 'Algorithms',
      color: 'blue',
      questionKeys: ['cs201-q-bs1', 'cs201-q-bs2', 'cs201-q-sort1', 'cs201-q-sort3', 'cs201-q-gr1', 'cs201-q-gr2'],
    },
    {
      courseCode: 'CS201',
      instructorKey: 'inst1',
      name: 'Exam-Core',
      color: 'emerald',
      questionKeys: ['cs201-q-bs1', 'cs201-q-sort1', 'cs201-q-gr1', 'cs201-q-gr2'],
    },
    {
      courseCode: 'CS301',
      instructorKey: 'inst1',
      name: 'Schema-Design',
      color: 'purple',
      questionKeys: ['cs301-q-norm1', 'cs301-q-norm2'],
    },
    {
      courseCode: 'CS301',
      instructorKey: 'inst1',
      name: 'Performance',
      color: 'amber',
      questionKeys: ['cs301-q-tx1', 'cs301-q-tx2'],
    },
    {
      courseCode: 'AI401',
      instructorKey: 'inst2',
      name: 'Evaluation',
      color: 'rose',
      questionKeys: ['ai401-q-eval1', 'ai401-q-eval2', 'ai401-q-eval3'],
    },
  ];

  for (const ts of tagSeeds) {
    const courseId = coursesByCode.get(ts.courseCode);
    const instructor = usersByKey.get(ts.instructorKey);
    if (!courseId || !instructor) continue;
    const tag = await prisma.questionTag.upsert({
      where: {
        courseId_normalizedName: { courseId, normalizedName: normalizeText(ts.name) },
      },
      update: { name: ts.name, color: ts.color },
      create: {
        courseId,
        name: ts.name,
        normalizedName: normalizeText(ts.name),
        color: ts.color,
        createdById: instructor.id,
      },
      select: { id: true },
    });
    for (const qKey of ts.questionKeys) {
      const q = questionsByKey.get(qKey);
      if (!q) continue;
      await prisma.questionTagAssignment.upsert({
        where: { questionId_tagId: { questionId: q.id, tagId: tag.id } },
        update: {},
        create: { questionId: q.id, tagId: tag.id },
      });
    }
  }

  // 7. Seed default achievements & institutional hierarchy
  await ensureDefaultAchievements();
  const inst = await prisma.institution.upsert({
    where: { code: 'EDUAI' },
    update: {},
    create: { name: 'EduIntelligence University', code: 'EDUAI', domain: 'eduintelligence.edu' },
  });
  await prisma.department.upsert({
    where: { id: 'seed-dept-cs' },
    update: {},
    create: {
      id: 'seed-dept-cs',
      institutionId: inst.id,
      name: 'Computer Science & Engineering',
      code: 'CS',
      description: 'Core algorithms, systems, and databases.',
    },
  });
  const year = await prisma.academicYear.upsert({
    where: { id: 'seed-ay-2026' },
    update: {},
    create: {
      id: 'seed-ay-2026',
      institutionId: inst.id,
      name: '2026-2027',
      startDate: new Date('2026-08-01T00:00:00Z'),
      endDate: new Date('2027-05-31T23:59:59Z'),
      isCurrent: true,
    },
  });
  await prisma.semester.upsert({
    where: { id: 'seed-sem-fall-2026' },
    update: {},
    create: {
      id: 'seed-sem-fall-2026',
      academicYearId: year.id,
      name: 'Fall 2026',
      termNumber: 1,
      startDate: new Date('2026-08-01T00:00:00Z'),
      endDate: new Date('2026-12-20T23:59:59Z'),
      isCurrent: true,
    },
  });
  await prisma.announcement.upsert({
    where: { id: 'seed-ann-welcome' },
    update: {},
    create: {
      id: 'seed-ann-welcome',
      authorId: usersByKey.get('admin')!.id,
      title: 'Welcome to EduIntelligence AI',
      content: 'Explore adaptive practice, your AI study planner, RAG learning assistant, and achievements!',
      isPinned: true,
    },
  });

  const [userCount, courseCount, attemptCount, recCount] = await Promise.all([
    prisma.user.count(),
    prisma.course.count(),
    prisma.attempt.count(),
    prisma.recommendation.count(),
  ]);

  console.log('Seed completed successfully:');
  console.log(`  Totals -> Users: ${userCount}, Courses: ${courseCount}, Attempts: ${attemptCount}, Recommendations: ${recCount}`);
  console.log('  Primary demo accounts (passwords loaded from env or defaults):');
  console.log(`    ADMIN:      ${usersByKey.get('admin')!.email}`);
  console.log(`    INSTRUCTOR: ${usersByKey.get('inst1')!.email}`);
  console.log(`    INSTRUCTOR: ${usersByKey.get('inst2')!.email}`);
  console.log(`    STUDENT:    ${usersByKey.get('stud1')!.email}`);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err instanceof Error ? err.message : 'Unknown error');
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
