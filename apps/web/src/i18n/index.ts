import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

const resources = {
  en: {
    translation: {
      appName: 'TeamForge',
      tagline: 'Project Management & Team Collaboration',
      nav: {
        dashboard: 'Dashboard',
        projects: 'Projects',
        reports: 'Reports & Analytics',
        notifications: 'Notifications',
        settings: 'Workspace Settings',
        profile: 'Profile & Sessions',
        logout: 'Sign Out',
        searchPlaceholder: 'Search projects, tasks, members...',
        openWorkspace: 'Open Workspace',
      },
      landing: {
        badge: 'Multi-Tenant Project & Team Management',
        heroTitle: 'Ship software faster with unified projects, workflows, and real-time clarity.',
        heroDesc:
          'Built with deterministic workflows, server-side workspace and project access checks, optimistic concurrency, and English/Arabic RTL support.',
        getStarted: 'Get Started Free',
        f1Title: 'Multi-View Task Engine',
        f1Desc:
          'Switch seamlessly between Kanban boards, sortable Lists, Calendar schedules, and Timeline Gantt views over the same real-time data.',
        f2Title: 'Workspace & Project Access Control',
        f2Desc:
          'Role-based workspace and project permissions enforced server-side with Argon2id authentication and rotating refresh tokens.',
        f3Title: 'Deterministic Workflows & Dependencies',
        f3Desc:
          'Configure custom statuses, WIP limits, allowed transitions, subtask hierarchies, and cycle-checked blocking dependencies.',
        f4Title: 'Project Reporting & Time Tracking',
        f4Desc:
          'Track cycle time, throughput, member workload, and estimated vs. actual hours with project and workspace reports.',
      },
      auth: {
        signIn: 'Sign In',
        signUp: 'Create Account',
        email: 'Email address',
        password: 'Password',
        displayName: 'Full name',
        forgotPassword: 'Forgot password?',
        noAccount: "Don't have an account?",
        hasAccount: 'Already have an account?',
        verifyEmail: 'Verify Email',
        resetPassword: 'Reset Password',
        acceptInvite: 'Accept Invitation',
        passwordHint: 'Min 8 chars with uppercase, lowercase, and a number.',
        sendResetLink: 'Send Reset Link',
        newPassword: 'New password',
        accountCreated: 'Account created! Redirecting to sign in...',
        loginError: 'Invalid email or password',
        registerError: 'Registration failed',
        verifyTokenPlaceholder: 'Verification token',
        verifySuccess: 'Email verified successfully! You may sign in.',
        verifyError: 'Verification failed',
        resetSent: 'If an account with that email exists, a reset link has been sent.',
        resetTokenPlaceholder: 'Reset token',
        resetSuccess: 'Password reset successfully. Please sign in.',
        resetError: 'Password reset failed',
        inviteTokenPlaceholder: 'Invitation token',
        inviteError: 'Failed to accept invitation',
      },
      dashboard: {
        totalProjects: 'Total Projects',
        completedTasks: 'Completed Tasks',
        inProgress: 'In Progress',
        overdueTasks: 'Overdue Tasks',
        viewAll: 'View all',
        selectWorkspacePrompt: 'Create or select a workspace from the sidebar to get started.',
      },
      workspace: {
        create: 'New Workspace',
        createPlaceholder: 'e.g. Acme Engineering',
        switch: 'Switch Workspace',
        members: 'Members',
        invitations: 'Invitations',
        activity: 'Activity Feed',
        inviteMember: 'Invite Member',
        invitePlaceholder: 'teammate@company.com',
        sendInvite: 'Send Invite',
        inviteSent: 'Invitation sent successfully!',
        revoke: 'Revoke',
      },
      project: {
        create: 'New Project',
        namePlaceholder: 'Project name',
        keyPlaceholder: 'Key (e.g. CORE)',
        descPlaceholder: 'Description',
        filterPlaceholder: 'Filter projects...',
        workspaceVisible: 'Workspace Visible',
        private: 'Private',
        tasksCount: '{{count}} tasks',
        board: 'Kanban Board',
        list: 'List View',
        calendar: 'Calendar',
        timeline: 'Timeline / Gantt',
        milestones: 'Milestones',
        exportCsv: 'Export CSV',
        quickAddPlaceholder: 'Quick add task title and press Enter...',
        allPriorities: 'All Priorities',
        allStatuses: 'All Statuses',
        selectedCount: '{{count}} selected',
        markHigh: 'Mark High Priority',
        archive: 'Archive',
        noDueDate: 'No due date',
        commentsCount: '{{count}} comments',
        calendarTitle: 'Monthly Task Schedule',
        timelineTitle: 'Project Timeline & Dependencies',
        unscheduled: 'Unscheduled',
        today: 'Today',
      },
      task: {
        create: 'New Task',
        title: 'Task title',
        description: 'Description',
        priority: 'Priority',
        status: 'Status',
        type: 'Type',
        dueDate: 'Due Date',
        startDate: 'Start Date',
        subtasks: 'Subtasks',
        addSubtask: 'Add subtask...',
        dependencies: 'Dependencies',
        selectTask: 'Select task...',
        link: 'Link',
        comments: 'Comments',
        commentPlaceholder: 'Write a comment (use @name to mention)...',
        send: 'Send',
        attachments: 'Attachments',
        timeTracking: 'Time Tracking',
        loggedMins: '{{count}}m logged',
        startTimer: 'Start Timer',
        stopTimer: 'Stop Timer',
        logMins: '+ Log mins',
        save: 'Save Changes',
        saved: 'Task updated successfully',
        created: 'Task created',
        moved: 'Task status updated',
        deleted: 'Task archived',
        deleteConfirm: 'Archive this task?',
        conflictWarning: 'This task was updated by someone else. Reload to get the latest version.',
        reload: 'Reload',
        key: 'Key',
        assignees: 'Assigned To',
        selectAssignee: 'Assign member...',
        helpers: 'Authorized Helpers',
        addHelper: 'Allow Helper',
        helperHint: 'Only the project manager, assigned owner, or authorized helpers can open this task.',
        helperAdded: 'Helper permission granted',
        helperRemoved: 'Helper permission revoked',
        restricted: 'Restricted',
        restrictedToast: 'Access restricted: only the assigned owner or an authorized helper can open this task.',
      },
      reports: {
        workspaceWide: 'Workspace-wide Analytics',
        completionRate: 'Completion Rate',
        totalCompleted: 'Completed / Total',
        estVsActual: 'Est. vs Actual Time',
        avgCycleTime: 'Avg Cycle Time',
        tasksByPriority: 'Tasks by Priority',
        tasksByStatus: 'Tasks by Status',
        workloadByMember: 'Workload by Member',
        member: 'Member',
        assigned: 'Assigned',
        completed: 'Completed',
        progress: 'Progress',
        noAssignedTasks: 'No assigned tasks yet.',
      },
      notifications: {
        markAllRead: 'Mark all read',
        markRead: 'Mark read',
        markedAllRead: 'All notifications marked as read',
      },
      profile: {
        name: 'Name',
        email: 'Email',
        emailVerified: 'Email Verified',
        yes: 'Yes',
        pending: 'Pending',
        activeSessions: 'Active Sessions',
        created: 'Created',
        revoke: 'Revoke',
        sessionRevoked: 'Session revoked',
      },
      priorities: {
        LOW: 'Low',
        MEDIUM: 'Medium',
        HIGH: 'High',
        URGENT: 'Urgent',
      },
      roles: {
        OWNER: 'Owner',
        ADMIN: 'Admin',
        MEMBER: 'Member',
      },
      daysShort: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      errors: {
        notFound: 'The page you requested could not be found.',
        forbidden: 'You do not have permission to access this resource.',
        backDashboard: 'Return to Dashboard',
      },
      common: {
        loading: 'Loading...',
        cancel: 'Cancel',
        confirm: 'Confirm',
        add: 'Add',
        delete: 'Delete',
        empty: 'No items found.',
      },
    },
  },
  ar: {
    translation: {
      appName: 'تيم فورج',
      tagline: 'إدارة المشاريع وتعاون الفرق',
      nav: {
        dashboard: 'لوحة التحكم',
        projects: 'المشاريع',
        reports: 'التقارير والتحليلات',
        notifications: 'الإشعارات',
        settings: 'إعدادات مساحة العمل',
        profile: 'الملف الشخصي والجلسات',
        logout: 'تسجيل الخروج',
        searchPlaceholder: 'ابحث في المشاريع والمهام والأعضاء...',
        openWorkspace: 'فتح مساحة العمل',
      },
      landing: {
        badge: 'منصة متعددة مساحات العمل لإدارة المشاريع والفرق',
        heroTitle: 'أنجز مشاريعك البرمجية بسرعة أكبر مع إدارة موحدة وتحديثات فورية.',
        heroDesc:
          'مبنية على مسارات عمل محددة، والتحقق من صلاحيات مساحات العمل والمشاريع على الخادم، وإدارة التزامن، ودعم العربية والإنجليزية.',
        getStarted: 'ابدأ مجاناً',
        f1Title: 'محرك مهام متعدد العروض',
        f1Desc:
          'تنقّل بسلاسة بين لوحة كانبان، عرض القائمة، التقويم الشهري، والجدول الزمني (Gantt) على نفس البيانات الفورية.',
        f2Title: 'صلاحيات مساحات العمل والمشاريع',
        f2Desc:
          'صلاحيات دقيقة على مستوى مساحة العمل والمشروع مفروضة على الخادم مع تشفير Argon2id وتدوير رموز الجلسات.',
        f3Title: 'مسارات عمل وتبعيات ذكية',
        f3Desc:
          'خصّص الحالات، حدود العمل الجاري (WIP)، الانتقالات المسموحة، المهام الفرعية، واكتشاف التبعيات الدائرية تلقائياً.',
        f4Title: 'تقارير المشاريع وتتبع الوقت',
        f4Desc:
          'تابع معدل الإنجاز وزمن الدورة وعبء العمل ومقارنة الوقت المقدر بالفعلي من خلال تقارير المشاريع ومساحات العمل.',
      },
      auth: {
        signIn: 'تسجيل الدخول',
        signUp: 'إنشاء حساب',
        email: 'البريد الإلكتروني',
        password: 'كلمة المرور',
        displayName: 'الاسم الكامل',
        forgotPassword: 'نسيت كلمة المرور؟',
        noAccount: 'ليس لديك حساب؟',
        hasAccount: 'لديك حساب بالفعل؟',
        verifyEmail: 'تأكيد البريد الإلكتروني',
        resetPassword: 'إعادة تعيين كلمة المرور',
        acceptInvite: 'قبول الدعوة',
        passwordHint: '8 أحرف على الأقل تشمل حرفاً كبيراً وحرفاً صغيراً ورقماً.',
        sendResetLink: 'إرسال رابط إعادة التعيين',
        newPassword: 'كلمة المرور الجديدة',
        accountCreated: 'تم إنشاء الحساب بنجاح! جاري التحويل لتسجيل الدخول...',
        loginError: 'البريد الإلكتروني أو كلمة المرور غير صحيحة',
        registerError: 'تعذّر إنشاء الحساب',
        verifyTokenPlaceholder: 'رمز التوثيق',
        verifySuccess: 'تم توثيق بريدك الإلكتروني بنجاح! يمكنك تسجيل الدخول الآن.',
        verifyError: 'رمز التوثيق غير صالح أو منتهي الصلاحية',
        resetSent: 'إذا كان البريد الإلكتروني مسجلاً، فقد تم إرسال رابط إعادة التعيين.',
        resetTokenPlaceholder: 'رمز إعادة التعيين',
        resetSuccess: 'تمت إعادة تعيين كلمة المرور بنجاح. يمكنك تسجيل الدخول الآن.',
        resetError: 'فشلت إعادة تعيين كلمة المرور',
        inviteTokenPlaceholder: 'رمز الدعوة',
        inviteError: 'تعذّر قبول الدعوة',
      },
      dashboard: {
        totalProjects: 'إجمالي المشاريع',
        completedTasks: 'المهام المكتملة',
        inProgress: 'قيد التنفيذ',
        overdueTasks: 'المهام المتأخرة',
        viewAll: 'عرض الكل',
        selectWorkspacePrompt: 'أنشئ مساحة عمل جديدة أو اختر واحدة من القائمة الجانبية للبدء.',
      },
      workspace: {
        create: 'مساحة عمل جديدة',
        createPlaceholder: 'مثال: فريق التطوير الأساسي',
        switch: 'تبديل مساحة العمل',
        members: 'الأعضاء',
        invitations: 'الدعوات',
        activity: 'سجل النشاط',
        inviteMember: 'دعوة عضو جديد',
        invitePlaceholder: 'teammate@company.com',
        sendInvite: 'إرسال الدعوة',
        inviteSent: 'تم إرسال الدعوة بنجاح!',
        revoke: 'إلغاء الدعوة',
      },
      project: {
        create: 'مشروع جديد',
        namePlaceholder: 'اسم المشروع',
        keyPlaceholder: 'الرمز المختصر (مثل CORE)',
        descPlaceholder: 'وصف المشروع',
        filterPlaceholder: 'تصفية المشاريع...',
        workspaceVisible: 'مرئي لمساحة العمل',
        private: 'خاص',
        tasksCount: '{{count}} مهام',
        board: 'لوحة كانبان',
        list: 'عرض القائمة',
        calendar: 'التقويم',
        timeline: 'الجدول الزمني',
        milestones: 'المعالم الرئيسية',
        exportCsv: 'تصدير CSV',
        quickAddPlaceholder: 'أضف عنوان مهمة سريعة واضغط Enter...',
        allPriorities: 'كل الأولويات',
        allStatuses: 'كل الحالات',
        selectedCount: 'تم تحديد {{count}}',
        markHigh: 'تعيين أولوية عالية',
        archive: 'أرشفة',
        noDueDate: 'بدون موعد استحقاق',
        commentsCount: '{{count}} تعليقات',
        calendarTitle: 'جدول المهام الشهري',
        timelineTitle: 'الجدول الزمني والتبعيات',
        unscheduled: 'غير مجدولة',
        today: 'اليوم',
      },
      task: {
        create: 'مهمة جديدة',
        title: 'عنوان المهمة',
        description: 'الوصف',
        priority: 'الأولوية',
        status: 'الحالة',
        type: 'النوع',
        dueDate: 'تاريخ الاستحقاق',
        startDate: 'تاريخ البدء',
        subtasks: 'المهام الفرعية',
        addSubtask: 'إضافة مهمة فرعية...',
        dependencies: 'التبعيات',
        selectTask: 'اختر مهمة...',
        link: 'ربط',
        comments: 'التعليقات',
        commentPlaceholder: 'اكتب تعليقاً (استخدم @الاسم للإشارة)...',
        send: 'إرسال',
        attachments: 'المرفقات',
        timeTracking: 'تتبع الوقت',
        loggedMins: '{{count}} دقيقة مسجلة',
        startTimer: 'بدء المؤقت',
        stopTimer: 'إيقاف المؤقت',
        logMins: '+ تسجيل دقائق',
        save: 'حفظ التغييرات',
        saved: 'تم حفظ التعديلات بنجاح',
        created: 'تم إنشاء المهمة بنجاح',
        moved: 'تم تحديث حالة المهمة',
        deleted: 'تم أرشفة المهمة',
        deleteConfirm: 'هل تريد أرشفة هذه المهمة؟',
        conflictWarning: 'تم تعديل هذه المهمة من قبل مستخدم آخر. أعد التحميل للحصول على أحدث نسخة.',
        reload: 'إعادة التحميل',
        key: 'الرمز',
        assignees: 'المكلفون بالمهمة',
        selectAssignee: 'اختر المكلف بالمهمة...',
        helpers: 'المساعدون المصرّح لهم',
        addHelper: 'سماح بالمساعدة',
        helperHint: 'لا يستطيع فتح هذه المهمة إلا قائد المشروع، أو صاحب المهمة المكلف بها، أو من يسمح له بمساعدته.',
        helperAdded: 'تم منح إذن المساعدة في المهمة',
        helperRemoved: 'تم إلغاء إذن المساعدة',
        restricted: 'مقيّدة',
        restrictedToast: 'هذه المهمة مقيّدة: لا يمكن فتحها إلا لصاحب المهمة المكلف بها أو من سمح له بمساعدته.',
      },
      reports: {
        workspaceWide: 'تحليلات مساحة العمل بالكامل',
        completionRate: 'نسبة الإنجاز',
        totalCompleted: 'المكتملة / الإجمالي',
        estVsActual: 'الوقت المقدر مقابل الفعلي',
        avgCycleTime: 'متوسط زمن الدورة',
        tasksByPriority: 'المهام حسب الأولوية',
        tasksByStatus: 'المهام حسب الحالة',
        workloadByMember: 'توزيع العمل حسب العضو',
        member: 'العضو',
        assigned: 'المُسندة',
        completed: 'المكتملة',
        progress: 'التقدم',
        noAssignedTasks: 'لا توجد مهام مسندة بعد.',
      },
      notifications: {
        markAllRead: 'تحديد الكل كمقروء',
        markRead: 'تحديد كمقروء',
        markedAllRead: 'تم تحديد جميع الإشعارات كمقروءة',
      },
      profile: {
        name: 'الاسم',
        email: 'البريد الإلكتروني',
        emailVerified: 'حالة توثيق البريد',
        yes: 'موثّق',
        pending: 'بانتظار التوثيق',
        activeSessions: 'الجلسات النشطة',
        created: 'تاريخ الإنشاء',
        revoke: 'إنهاء الجلسة',
        sessionRevoked: 'تم إنهاء الجلسة بنجاح',
      },
      priorities: {
        LOW: 'منخفضة',
        MEDIUM: 'متوسطة',
        HIGH: 'عالية',
        URGENT: 'عاجلة',
      },
      roles: {
        OWNER: 'مالك',
        ADMIN: 'مشرف',
        MEMBER: 'عضو',
      },
      daysShort: ['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'],
      errors: {
        notFound: 'الصفحة التي تبحث عنها غير موجودة.',
        forbidden: 'ليست لديك صلاحية للوصول إلى هذا المورد.',
        backDashboard: 'العودة إلى لوحة التحكم',
      },
      common: {
        loading: 'جاري التحميل...',
        cancel: 'إلغاء',
        confirm: 'تأكيد',
        add: 'إضافة',
        delete: 'حذف',
        empty: 'لا توجد عناصر.',
      },
    },
  },
};

i18n.use(initReactI18next).init({
  resources,
  lng: localStorage.getItem('tf_locale') || 'ar',
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

export function applyDirectionAndTheme(locale: 'en' | 'ar', theme: 'light' | 'dark') {
  document.documentElement.lang = locale;
  document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
  document.documentElement.classList.toggle('dark', theme === 'dark');
  localStorage.setItem('tf_locale', locale);
  localStorage.setItem('tf_theme', theme);
}

export function formatLocaleDate(dateStr?: string | null, locale: 'en' | 'ar' = 'en') {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(d);
}


const STATUS_AR: Record<string, string> = {
  backlog: 'قائمة الانتظار',
  todo: 'للتنفيذ',
  in_progress: 'قيد التنفيذ',
  in_review: 'قيد المراجعة',
  done: 'مكتمل',
  blocked: 'معلّق / محظور',
  cancelled: 'ملغي',
};

const ACTIVITY_AR: Record<string, string> = {
  'workspace.created': 'أنشأ مساحة العمل',
  'project.created': 'أنشأ مشروعاً جديداً',
  'task.created': 'أنشأ مهمة جديدة',
  'task.updated': 'حدّث تفاصيل المهمة',
  'task.status_changed': 'غيّر حالة المهمة',
  'task.archived': 'أرشف المهمة',
  'task.helper_added': 'منح إذن مساعدة في مهمة',
  'task.helper_removed': 'ألغى إذن مساعدة في مهمة',
  'member.joined': 'انضم إلى مساحة العمل',
};

const DEP_AR: Record<string, string> = {
  BLOCKS: 'يمنع تنفيذ',
  IS_BLOCKED_BY: 'معتمد على',
  RELATES_TO: 'مرتبط بـ',
};

const INVITE_STATUS_AR: Record<string, string> = {
  PENDING: 'قيد الانتظار',
  ACCEPTED: 'مقبولة',
  REJECTED: 'مرفوضة',
  REVOKED: 'ملغاة',
  EXPIRED: 'منتهية الصلاحية',
};

export function translateStatusName(status?: { slug?: string; name?: string } | null, locale: 'en' | 'ar' = 'ar') {
  if (!status) return '—';
  if (locale === 'ar' && status.slug && STATUS_AR[status.slug]) {
    return STATUS_AR[status.slug];
  }
  return status.name || '—';
}

export function translateActivityAction(action: string, locale: 'en' | 'ar' = 'ar') {
  if (locale === 'ar' && ACTIVITY_AR[action]) return ACTIVITY_AR[action];
  return action;
}

export function translateDependencyType(type: string, locale: 'en' | 'ar' = 'ar') {
  if (locale === 'ar' && DEP_AR[type]) return DEP_AR[type];
  return type;
}

export function translateInviteStatus(status: string, locale: 'en' | 'ar' = 'ar') {
  if (locale === 'ar' && INVITE_STATUS_AR[status]) return INVITE_STATUS_AR[status];
  return status;
}

export default i18n;
