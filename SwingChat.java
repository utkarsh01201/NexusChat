import javax.swing.*;
import javax.swing.border.*;
import java.awt.*;
import java.awt.event.*;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.List;
import java.util.Timer;
import java.util.concurrent.atomic.AtomicReference;

// MongoDB imports (mongo-java-driver 3.12.x)
import com.mongodb.MongoClient;
import com.mongodb.MongoClientURI;
import com.mongodb.client.MongoCollection;
import com.mongodb.client.MongoDatabase;
import com.mongodb.client.MongoCursor;
import com.mongodb.client.model.Filters;
import com.mongodb.client.model.Sorts;
import com.mongodb.client.model.Updates;
import com.mongodb.client.model.IndexOptions;
import org.bson.Document;
import org.bson.types.ObjectId;
import org.bson.conversions.Bson;

/**
 * SwingChat – Real-Time Chat Application
 * Backend: MongoDB Atlas
 * UI:      Java Swing (dark premium theme)
 */
public class SwingChat extends JFrame {

    // ─── MongoDB Config ───────────────────────────────────────────────────────
    private static final String MONGO_URI = "mongodb+srv://Utkarsh1201:Utkarsh1201@cluster0.6h3vl0k.mongodb.net/chatapp?retryWrites=true&w=majority&appName=Cluster0";
    private static final String DB_NAME   = "chatapp";

    // ─── Color Palette ────────────────────────────────────────────────────────
    private static final Color C_BG       = new Color(13,  17,  23);
    private static final Color C_PANEL    = new Color(22,  27,  34);
    private static final Color C_BORDER   = new Color(48,  54,  61);
    private static final Color C_ACCENT   = new Color(88, 166, 255);
    private static final Color C_ACCENT2  = new Color(56, 189, 248);
    private static final Color C_SUCCESS  = new Color(63, 185, 80);
    private static final Color C_DANGER   = new Color(248, 81, 73);
    private static final Color C_TEXT     = new Color(230, 237, 243);
    private static final Color C_MUTED    = new Color(125, 133, 144);
    private static final Color C_INPUT    = new Color(30,  36,  44);

    private static final Font FONT_TITLE  = new Font("Segoe UI", Font.BOLD, 28);
    private static final Font FONT_LABEL  = new Font("Segoe UI", Font.PLAIN, 13);
    private static final Font FONT_BOLD   = new Font("Segoe UI", Font.BOLD, 13);
    private static final Font FONT_BTN    = new Font("Segoe UI", Font.BOLD, 13);
    private static final Font FONT_MSG    = new Font("Segoe UI", Font.PLAIN, 13);
    private static final Font FONT_STATUS = new Font("Segoe UI", Font.PLAIN, 11);

    // ─── MongoDB State ───────────────────────────────────────────────────────
    private MongoClient          mongoClient;
    private MongoDatabase        database;
    private MongoCollection<Document> colUsers;
    private MongoCollection<Document> colGroupMsgs;
    private MongoCollection<Document> colPrivateMsgs;
    private boolean dbConnected = false;

    // ─── App State ────────────────────────────────────────────────────────────
    private String currentUser;
    private String currentFullName;

    // ─── UI ───────────────────────────────────────────────────────────────────
    private CardLayout cardLayout;
    private JPanel     mainPanel;
    private JLabel     statusLabel;

    private JTextPane   groupChatPane;
    private JTextPane   privateChatPane;
    private JTextField  groupMsgField;
    private JTextField  privateMsgField;
    private JComboBox<String> userComboBox;
    private JButton     groupTabBtn, privateTabBtn;
    private JPanel      chatContentPanel;
    private CardLayout  chatCardLayout;

    // ─── Polling ──────────────────────────────────────────────────────────────
    private Timer groupPoller;
    private Timer privatePoller;
    private final AtomicReference<ObjectId> lastGroupMsgOid   = new AtomicReference<>(null);
    private final AtomicReference<ObjectId> lastPrivateMsgOid = new AtomicReference<>(null);

    // ═══════════════════════════════════════════════════════════════════════════
    public SwingChat() {
        setTitle("SwingChat — MongoDB Edition");
        setDefaultCloseOperation(EXIT_ON_CLOSE);
        setSize(520, 560);
        setMinimumSize(new Dimension(460, 520));
        setLocationRelativeTo(null);
        buildUI();
        connectMongo();
        setVisible(true);
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // UI CONSTRUCTION
    // ═══════════════════════════════════════════════════════════════════════════

    private void buildUI() {
        getContentPane().setBackground(C_BG);
        setLayout(new BorderLayout());

        cardLayout = new CardLayout();
        mainPanel  = new JPanel(cardLayout);
        mainPanel.setBackground(C_BG);

        mainPanel.add(buildWelcomePage(),  "WELCOME");
        mainPanel.add(buildLoginPage(),    "LOGIN");
        mainPanel.add(buildRegisterPage(), "REGISTER");
        mainPanel.add(buildChatPage(),     "CHAT");

        add(mainPanel,      BorderLayout.CENTER);
        add(buildStatusBar(), BorderLayout.SOUTH);
        cardLayout.show(mainPanel, "WELCOME");
    }

    // ─── Status Bar ──────────────────────────────────────────────────────────
    private JPanel buildStatusBar() {
        JPanel bar = new JPanel(new FlowLayout(FlowLayout.LEFT, 10, 4));
        bar.setBackground(new Color(8, 11, 16));
        bar.setBorder(new MatteBorder(1, 0, 0, 0, C_BORDER));
        statusLabel = new JLabel("Status: Connecting to MongoDB…");
        statusLabel.setFont(FONT_STATUS);
        statusLabel.setForeground(C_MUTED);
        bar.add(statusLabel);
        return bar;
    }

    private void setStatus(String text, boolean ok) {
        SwingUtilities.invokeLater(() -> {
            statusLabel.setText("Status: " + text + (ok ? " ✓" : " ✗"));
            statusLabel.setForeground(ok ? C_SUCCESS : C_DANGER);
        });
    }

    // ─── Welcome Page ────────────────────────────────────────────────────────
    private JPanel buildWelcomePage() {
        JPanel page = darkPage();
        page.setLayout(new GridBagLayout());

        JPanel card = glassCard(360, 370);
        card.setLayout(new BoxLayout(card, BoxLayout.Y_AXIS));
        card.add(Box.createVerticalStrut(30));
        card.add(centeredLabel("💬  SwingChat", FONT_TITLE, C_ACCENT));
        card.add(centeredLabel("Real-Time · MongoDB Atlas", FONT_LABEL, C_MUTED));
        card.add(Box.createVerticalStrut(40));

        JButton loginBtn = accentBtn("  Login  ", C_ACCENT);
        JButton regBtn   = outlineBtn("  Register  ");
        JButton testBtn  = ghostBtn("Test DB Connection");
        JButton reconBtn = ghostBtn("Reconnect DB");

        for (JButton b : new JButton[]{loginBtn, regBtn, testBtn, reconBtn}) {
            b.setAlignmentX(Component.CENTER_ALIGNMENT);
            card.add(b);
            card.add(Box.createVerticalStrut(10));
        }
        card.add(Box.createVerticalStrut(20));

        loginBtn.addActionListener(e -> cardLayout.show(mainPanel, "LOGIN"));
        regBtn.addActionListener(e   -> cardLayout.show(mainPanel, "REGISTER"));
        testBtn.addActionListener(e  -> testConnection());
        reconBtn.addActionListener(e -> connectMongo());

        page.add(card);
        return page;
    }

    // ─── Login Page ──────────────────────────────────────────────────────────
    private JPanel buildLoginPage() {
        JPanel page = darkPage();
        page.setLayout(new GridBagLayout());

        JPanel card = glassCard(400, 340);
        card.setLayout(new GridBagLayout());
        GridBagConstraints gc = formGC();

        gc.gridx = 0; gc.gridy = 0; gc.gridwidth = 2;
        JLabel title = new JLabel("LOGIN", SwingConstants.CENTER);
        title.setFont(FONT_TITLE); title.setForeground(C_TEXT);
        card.add(title, gc);

        JTextField    userField = darkField("Username");
        JPasswordField passField = darkPassField();

        addFormRow(card, gc, "Username", userField,  1);
        addFormRow(card, gc, "Password", passField,  2);

        gc.gridy = 3; gc.gridwidth = 1; gc.gridx = 0; gc.weightx = 0.5;
        JButton backBtn  = outlineBtn("Back");
        card.add(backBtn, gc);
        gc.gridx = 1;
        JButton loginBtn = accentBtn("Login", C_ACCENT);
        card.add(loginBtn, gc);

        backBtn.addActionListener(e  -> cardLayout.show(mainPanel, "WELCOME"));
        ActionListener doLogin = e -> doLogin(userField.getText().trim(), new String(passField.getPassword()));
        loginBtn.addActionListener(doLogin);
        userField.addActionListener(doLogin);
        passField.addActionListener(doLogin);

        page.add(card);
        return page;
    }

    // ─── Register Page ───────────────────────────────────────────────────────
    private JPanel buildRegisterPage() {
        JPanel page = darkPage();
        page.setLayout(new GridBagLayout());

        JPanel card = glassCard(420, 420);
        card.setLayout(new GridBagLayout());
        GridBagConstraints gc = formGC();

        gc.gridx = 0; gc.gridy = 0; gc.gridwidth = 2;
        JLabel title = new JLabel("REGISTER", SwingConstants.CENTER);
        title.setFont(FONT_TITLE); title.setForeground(C_TEXT);
        card.add(title, gc);

        JTextField    nameField  = darkField("John Doe");
        JTextField    phoneField = darkField("9876543210");
        JTextField    userField  = darkField("username");
        JPasswordField passField = darkPassField();

        addFormRow(card, gc, "Full Name", nameField,  1);
        addFormRow(card, gc, "Phone",     phoneField, 2);
        addFormRow(card, gc, "Username",  userField,  3);
        addFormRow(card, gc, "Password",  passField,  4);

        gc.gridy = 5; gc.gridwidth = 1; gc.gridx = 0; gc.weightx = 0.5;
        JButton backBtn   = outlineBtn("Back");
        card.add(backBtn, gc);
        gc.gridx = 1;
        JButton createBtn = accentBtn("Create Account", C_ACCENT2);
        card.add(createBtn, gc);

        backBtn.addActionListener(e  -> cardLayout.show(mainPanel, "WELCOME"));
        createBtn.addActionListener(e -> doRegister(
            nameField.getText().trim(), phoneField.getText().trim(),
            userField.getText().trim(), new String(passField.getPassword())));

        page.add(card);
        return page;
    }

    // ─── Chat Page ───────────────────────────────────────────────────────────
    private JPanel buildChatPage() {
        JPanel page = new JPanel(new BorderLayout());
        page.setBackground(C_BG);

        // Toolbar
        JPanel toolbar = new JPanel(new FlowLayout(FlowLayout.LEFT, 8, 8));
        toolbar.setBackground(C_PANEL);
        toolbar.setBorder(new MatteBorder(0, 0, 1, 0, C_BORDER));

        groupTabBtn   = tabBtn("💬  Group Chat",   true);
        privateTabBtn = tabBtn("🔒  Private Chat", false);
        JButton logoutBtn = dangerBtn("Logout");

        toolbar.add(groupTabBtn);
        toolbar.add(privateTabBtn);
        toolbar.add(Box.createHorizontalStrut(10));
        toolbar.add(logoutBtn);

        groupTabBtn.addActionListener(e   -> switchChatTab(true));
        privateTabBtn.addActionListener(e -> switchChatTab(false));
        logoutBtn.addActionListener(e     -> doLogout());

        // Content
        chatCardLayout   = new CardLayout();
        chatContentPanel = new JPanel(chatCardLayout);
        chatContentPanel.setBackground(C_BG);
        chatContentPanel.add(buildGroupPanel(),   "GROUP");
        chatContentPanel.add(buildPrivatePanel(), "PRIVATE");

        page.add(toolbar,          BorderLayout.NORTH);
        page.add(chatContentPanel, BorderLayout.CENTER);
        return page;
    }

    private JPanel buildGroupPanel() {
        JPanel panel = new JPanel(new BorderLayout());
        panel.setBackground(C_BG);

        JLabel roomLabel = new JLabel("🌐  Group Room", SwingConstants.CENTER);
        roomLabel.setFont(FONT_BOLD);
        roomLabel.setForeground(C_ACCENT);
        roomLabel.setBorder(new EmptyBorder(10, 0, 6, 0));
        panel.add(roomLabel, BorderLayout.NORTH);

        groupChatPane = styledPane();
        JScrollPane sp = darkScroll(groupChatPane);
        panel.add(sp, BorderLayout.CENTER);
        panel.add(buildInputRow(true), BorderLayout.SOUTH);
        return panel;
    }

    private JPanel buildPrivatePanel() {
        JPanel panel = new JPanel(new BorderLayout());
        panel.setBackground(C_BG);

        // Selector row
        JPanel sel = new JPanel(new FlowLayout(FlowLayout.LEFT, 8, 8));
        sel.setBackground(C_PANEL);
        sel.setBorder(new MatteBorder(0, 0, 1, 0, C_BORDER));

        JLabel lbl = new JLabel("Chat with:");
        lbl.setFont(FONT_LABEL); lbl.setForeground(C_TEXT);

        userComboBox = new JComboBox<>();
        userComboBox.setBackground(C_INPUT);
        userComboBox.setForeground(C_TEXT);
        userComboBox.setFont(FONT_LABEL);
        userComboBox.setPreferredSize(new Dimension(160, 30));
        userComboBox.addActionListener(e -> {
            lastPrivateMsgOid.set(null);
            privateChatPane.setText("");
            loadPrivateMessages();
        });

        JButton refBtn = ghostBtn("⟳  Refresh");
        refBtn.addActionListener(e -> loadUsers());

        sel.add(lbl); sel.add(userComboBox); sel.add(refBtn);
        panel.add(sel, BorderLayout.NORTH);

        privateChatPane = styledPane();
        panel.add(darkScroll(privateChatPane), BorderLayout.CENTER);
        panel.add(buildInputRow(false), BorderLayout.SOUTH);
        return panel;
    }

    private JPanel buildInputRow(boolean isGroup) {
        JPanel row = new JPanel(new BorderLayout(6, 0));
        row.setBackground(C_PANEL);
        row.setBorder(new CompoundBorder(
            new MatteBorder(1, 0, 0, 0, C_BORDER),
            new EmptyBorder(8, 10, 8, 10)));

        JTextField field = darkField("Type message here…");
        field.setFont(FONT_MSG);
        field.setPreferredSize(new Dimension(0, 36));

        JButton sendBtn = accentBtn("Send ➤", C_ACCENT);
        sendBtn.setPreferredSize(new Dimension(90, 36));

        row.add(field,   BorderLayout.CENTER);
        row.add(sendBtn, BorderLayout.EAST);

        if (isGroup) {
            groupMsgField = field;
            sendBtn.addActionListener(e -> sendGroupMessage());
            field.addActionListener(e   -> sendGroupMessage());
        } else {
            privateMsgField = field;
            sendBtn.addActionListener(e -> sendPrivateMessage());
            field.addActionListener(e   -> sendPrivateMessage());
        }
        return row;
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // MONGODB OPERATIONS
    // ═══════════════════════════════════════════════════════════════════════════

    private void connectMongo() {
        setStatus("Connecting to MongoDB Atlas…", false);
        SwingWorker<Boolean, Void> w = new SwingWorker<>() {
            @Override protected Boolean doInBackground() {
                try {
                    if (mongoClient != null) try { mongoClient.close(); } catch (Exception ignored) {}
                    MongoClientURI uri = new MongoClientURI(MONGO_URI);
                    mongoClient    = new MongoClient(uri);
                    database       = mongoClient.getDatabase(DB_NAME);
                    colUsers       = database.getCollection("users");
                    colGroupMsgs   = database.getCollection("group_messages");
                    colPrivateMsgs = database.getCollection("private_messages");
                    // Ping to verify connection
                    database.runCommand(new Document("ping", 1));
                    createIndexes();
                    return true;
                } catch (Exception e) {
                    e.printStackTrace();
                    return false;
                }
            }
            @Override protected void done() {
                try {
                    dbConnected = get();
                    setStatus(dbConnected ? "Connected to MongoDB Atlas" : "MongoDB Connection Failed", dbConnected);
                } catch (Exception ignored) {}
            }
        };
        w.execute();
    }

    private void createIndexes() {
        try {
            colUsers.createIndex(new Document("username", 1), new IndexOptions().unique(true));
            colGroupMsgs.createIndex(new Document("_id", 1));
            colPrivateMsgs.createIndex(new Document("sender_username", 1).append("receiver_username", 1));
        } catch (Exception ignored) {}
    }

    private void testConnection() {
        if (!dbConnected || database == null) {
            JOptionPane.showMessageDialog(this, "Not connected to MongoDB.", "Test", JOptionPane.WARNING_MESSAGE);
            return;
        }
        try {
            database.runCommand(new Document("ping", 1));
            JOptionPane.showMessageDialog(this, "✓  MongoDB Atlas connection is healthy!", "DB Test",
                JOptionPane.INFORMATION_MESSAGE);
        } catch (Exception e) {
            JOptionPane.showMessageDialog(this, "✗  MongoDB error: " + e.getMessage(), "DB Test",
                JOptionPane.ERROR_MESSAGE);
        }
    }

    // ─── Auth ────────────────────────────────────────────────────────────────
    private void doLogin(String username, String password) {
        if (username.isEmpty() || password.isEmpty()) { showError("Fill in all fields."); return; }
        if (!dbConnected) { showError("Not connected to MongoDB."); return; }

        SwingWorker<Document, Void> w = new SwingWorker<>() {
            @Override protected Document doInBackground() {
                return colUsers.find(Filters.and(
                    Filters.eq("username", username),
                    Filters.eq("password", password)
                )).first();
            }
            @Override protected void done() {
                try {
                    Document user = get();
                    if (user != null) {
                        currentUser     = username;
                        currentFullName = user.getString("full_name");
                        markOnline(true);
                        openChatPage();
                    } else {
                        showError("Invalid username or password.");
                    }
                } catch (Exception e) { showError("Login error: " + e.getMessage()); }
            }
        };
        w.execute();
    }

    private void doRegister(String fullName, String phone, String username, String password) {
        if (fullName.isEmpty() || username.isEmpty() || password.isEmpty()) {
            showError("Full Name, Username and Password are required."); return;
        }
        if (!dbConnected) { showError("Not connected to MongoDB."); return; }

        SwingWorker<String, Void> w = new SwingWorker<>() {
            @Override protected String doInBackground() {
                // Check if username exists
                Document existing = colUsers.find(Filters.eq("username", username)).first();
                if (existing != null) return "USERNAME_TAKEN";
                Document doc = new Document("full_name", fullName)
                    .append("phone",      phone)
                    .append("username",   username)
                    .append("password",   password)
                    .append("is_online",  false)
                    .append("created_at", new java.util.Date());
                colUsers.insertOne(doc);
                return "OK";
            }
            @Override protected void done() {
                try {
                    String result = get();
                    if ("OK".equals(result)) {
                        JOptionPane.showMessageDialog(SwingChat.this,
                            "✓  Account created! You can now log in.",
                            "Success", JOptionPane.INFORMATION_MESSAGE);
                        cardLayout.show(mainPanel, "LOGIN");
                    } else if ("USERNAME_TAKEN".equals(result)) {
                        showError("Username already taken. Choose another.");
                    }
                } catch (Exception e) { showError("Registration error: " + e.getMessage()); }
            }
        };
        w.execute();
    }

    private void doLogout() {
        stopPollers();
        markOnline(false);
        currentUser     = null;
        currentFullName = null;
        lastGroupMsgOid.set(null);
        lastPrivateMsgOid.set(null);
        if (groupChatPane   != null) groupChatPane.setText("");
        if (privateChatPane != null) privateChatPane.setText("");
        cardLayout.show(mainPanel, "WELCOME");
        setTitle("SwingChat — MongoDB Edition");
    }

    private void markOnline(boolean online) {
        if (colUsers == null || currentUser == null) return;
        try {
            colUsers.updateOne(
                Filters.eq("username", currentUser),
                Updates.set("is_online", online)
            );
        } catch (Exception ignored) {}
    }

    // ─── Open Chat ───────────────────────────────────────────────────────────
    private void openChatPage() {
        setTitle("SwingChat — " + currentFullName + " (@" + currentUser + ")");
        switchChatTab(true);
        loadUsers();
        loadGroupMessages(true);
        cardLayout.show(mainPanel, "CHAT");
        startPollers();
    }

    private void switchChatTab(boolean groupMode) {
        chatCardLayout.show(chatContentPanel, groupMode ? "GROUP" : "PRIVATE");
        groupTabBtn.setBackground(groupMode   ? C_ACCENT : C_PANEL);
        groupTabBtn.setForeground(groupMode   ? Color.WHITE : C_MUTED);
        privateTabBtn.setBackground(!groupMode ? C_ACCENT : C_PANEL);
        privateTabBtn.setForeground(!groupMode ? Color.WHITE : C_MUTED);
        if (!groupMode) {
            loadUsers();
            lastPrivateMsgOid.set(null);
            privateChatPane.setText("");
            loadPrivateMessages();
        }
    }

    // ─── Send Messages ───────────────────────────────────────────────────────
    private void sendGroupMessage() {
        String text = groupMsgField.getText().trim();
        if (text.isEmpty()) return;
        groupMsgField.setText("");
        SwingWorker<Void, Void> w = new SwingWorker<>() {
            @Override protected Void doInBackground() {
                colGroupMsgs.insertOne(new Document("sender_username", currentUser)
                    .append("message", text)
                    .append("sent_at", new java.util.Date()));
                return null;
            }
            @Override protected void done() { loadGroupMessages(false); }
        };
        w.execute();
    }

    private void sendPrivateMessage() {
        String text  = privateMsgField.getText().trim();
        String other = (String) userComboBox.getSelectedItem();
        if (text.isEmpty() || other == null) return;
        privateMsgField.setText("");
        SwingWorker<Void, Void> w = new SwingWorker<>() {
            @Override protected Void doInBackground() {
                colPrivateMsgs.insertOne(new Document("sender_username",   currentUser)
                    .append("receiver_username", other)
                    .append("message",           text)
                    .append("sent_at",           new java.util.Date())
                    .append("is_read",           false));
                return null;
            }
            @Override protected void done() { loadPrivateMessages(); }
        };
        w.execute();
    }

    // ─── Load Messages ───────────────────────────────────────────────────────
    private void loadGroupMessages(boolean fullLoad) {
        SwingWorker<List<Document>, Void> w = new SwingWorker<>() {
            @Override protected List<Document> doInBackground() {
                List<Document> rows = new ArrayList<>();
                Bson filter;
                if (fullLoad || lastGroupMsgOid.get() == null) {
                    filter = new Document(); // all
                } else {
                    filter = Filters.gt("_id", lastGroupMsgOid.get());
                }
                try (MongoCursor<Document> cur = colGroupMsgs
                        .find(filter)
                        .sort(Sorts.ascending("_id"))
                        .limit(fullLoad ? 200 : 100)
                        .iterator()) {
                    while (cur.hasNext()) rows.add(cur.next());
                }
                return rows;
            }
            @Override protected void done() {
                try {
                    List<Document> rows = get();
                    if (fullLoad) groupChatPane.setText("");
                    for (Document doc : rows) {
                        ObjectId oid = doc.getObjectId("_id");
                        appendGroupMsg(
                            doc.getString("sender_username"),
                            doc.getString("message"),
                            formatDate(doc.getDate("sent_at"))
                        );
                        if (lastGroupMsgOid.get() == null || oid.compareTo(lastGroupMsgOid.get()) > 0)
                            lastGroupMsgOid.set(oid);
                    }
                } catch (Exception ignored) {}
            }
        };
        w.execute();
    }

    private void loadPrivateMessages() {
        String other = (String) userComboBox.getSelectedItem();
        if (other == null || other.isEmpty()) return;

        SwingWorker<List<Document>, Void> w = new SwingWorker<>() {
            @Override protected List<Document> doInBackground() {
                List<Document> rows = new ArrayList<>();
                Bson convo = Filters.or(
                    Filters.and(Filters.eq("sender_username", currentUser),   Filters.eq("receiver_username", other)),
                    Filters.and(Filters.eq("sender_username", other),         Filters.eq("receiver_username", currentUser))
                );
                Bson filter = (lastPrivateMsgOid.get() == null)
                    ? convo
                    : Filters.and(convo, Filters.gt("_id", lastPrivateMsgOid.get()));
                try (MongoCursor<Document> cur = colPrivateMsgs
                        .find(filter)
                        .sort(Sorts.ascending("_id"))
                        .limit(200)
                        .iterator()) {
                    while (cur.hasNext()) rows.add(cur.next());
                }
                return rows;
            }
            @Override protected void done() {
                try {
                    List<Document> rows = get();
                    if (lastPrivateMsgOid.get() == null) privateChatPane.setText("");
                    for (Document doc : rows) {
                        ObjectId oid    = doc.getObjectId("_id");
                        String   sender = doc.getString("sender_username");
                        boolean  isMe   = sender.equals(currentUser);
                        appendPrivateMsg(sender, other,
                            doc.getString("message"),
                            formatDate(doc.getDate("sent_at")), isMe);
                        if (lastPrivateMsgOid.get() == null || oid.compareTo(lastPrivateMsgOid.get()) > 0)
                            lastPrivateMsgOid.set(oid);
                    }
                } catch (Exception ignored) {}
            }
        };
        w.execute();
    }

    private void loadUsers() {
        if (currentUser == null || colUsers == null) return;
        SwingWorker<List<String>, Void> w = new SwingWorker<>() {
            @Override protected List<String> doInBackground() {
                List<String> list = new ArrayList<>();
                try (MongoCursor<Document> cur = colUsers
                        .find(Filters.ne("username", currentUser))
                        .sort(Sorts.ascending("username"))
                        .iterator()) {
                    while (cur.hasNext()) list.add(cur.next().getString("username"));
                }
                return list;
            }
            @Override protected void done() {
                try {
                    List<String> users = get();
                    String sel = (String) userComboBox.getSelectedItem();
                    userComboBox.removeAllItems();
                    for (String u : users) userComboBox.addItem(u);
                    if (sel != null) userComboBox.setSelectedItem(sel);
                } catch (Exception ignored) {}
            }
        };
        w.execute();
    }

    // ─── Append to Chat Panes ────────────────────────────────────────────────
    private void appendGroupMsg(String sender, String msg, String time) {
        SwingUtilities.invokeLater(() -> {
            try {
                javax.swing.text.StyledDocument doc = groupChatPane.getStyledDocument();
                boolean isMe = sender.equals(currentUser);

                javax.swing.text.Style ts = groupChatPane.addStyle("t", null);
                javax.swing.text.StyleConstants.setForeground(ts, C_MUTED);
                javax.swing.text.StyleConstants.setFontSize(ts, 11);
                doc.insertString(doc.getLength(), "[" + time + "] ", ts);

                javax.swing.text.Style ns = groupChatPane.addStyle("n", null);
                javax.swing.text.StyleConstants.setForeground(ns, isMe ? C_ACCENT : C_ACCENT2);
                javax.swing.text.StyleConstants.setBold(ns, true);
                doc.insertString(doc.getLength(), sender + ":  ", ns);

                javax.swing.text.Style ms = groupChatPane.addStyle("m", null);
                javax.swing.text.StyleConstants.setForeground(ms, C_TEXT);
                doc.insertString(doc.getLength(), msg + "\n", ms);

                groupChatPane.setCaretPosition(doc.getLength());
            } catch (Exception ignored) {}
        });
    }

    private void appendPrivateMsg(String sender, String other, String msg, String time, boolean isMe) {
        SwingUtilities.invokeLater(() -> {
            try {
                javax.swing.text.StyledDocument doc = privateChatPane.getStyledDocument();

                javax.swing.text.Style ts = privateChatPane.addStyle("t", null);
                javax.swing.text.StyleConstants.setForeground(ts, C_MUTED);
                javax.swing.text.StyleConstants.setFontSize(ts, 11);
                doc.insertString(doc.getLength(), "[" + time + "] ", ts);

                javax.swing.text.Style ns = privateChatPane.addStyle("n", null);
                javax.swing.text.StyleConstants.setForeground(ns, isMe ? C_ACCENT : C_ACCENT2);
                javax.swing.text.StyleConstants.setBold(ns, true);
                String label = isMe ? "Me → " + other : sender + " → Me";
                doc.insertString(doc.getLength(), label + "  ", ns);

                javax.swing.text.Style ms = privateChatPane.addStyle("m", null);
                javax.swing.text.StyleConstants.setForeground(ms, C_TEXT);
                doc.insertString(doc.getLength(), msg + "\n", ms);

                privateChatPane.setCaretPosition(doc.getLength());
            } catch (Exception ignored) {}
        });
    }

    private String formatDate(java.util.Date d) {
        if (d == null) return "??:??";
        return new SimpleDateFormat("HH:mm").format(d);
    }

    // ─── Real-Time Pollers (1.5 s) ───────────────────────────────────────────
    private void startPollers() {
        stopPollers();
        groupPoller = new Timer(true);
        groupPoller.scheduleAtFixedRate(new TimerTask() {
            @Override public void run() { if (currentUser != null) loadGroupMessages(false); }
        }, 1500, 1500);
        privatePoller = new Timer(true);
        privatePoller.scheduleAtFixedRate(new TimerTask() {
            @Override public void run() { if (currentUser != null) loadPrivateMessages(); }
        }, 1500, 1500);
    }

    private void stopPollers() {
        if (groupPoller   != null) { groupPoller.cancel();   groupPoller   = null; }
        if (privatePoller != null) { privatePoller.cancel(); privatePoller = null; }
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // UI HELPERS
    // ═══════════════════════════════════════════════════════════════════════════

    private JPanel darkPage() {
        JPanel p = new JPanel(); p.setBackground(C_BG); return p;
    }

    private JPanel glassCard(int w, int h) {
        JPanel card = new JPanel() {
            @Override protected void paintComponent(Graphics g) {
                Graphics2D g2 = (Graphics2D) g.create();
                g2.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
                g2.setColor(C_PANEL);
                g2.fillRoundRect(0, 0, getWidth(), getHeight(), 18, 18);
                g2.setColor(C_BORDER);
                g2.drawRoundRect(0, 0, getWidth()-1, getHeight()-1, 18, 18);
                g2.dispose();
                super.paintComponent(g);
            }
        };
        card.setOpaque(false);
        card.setPreferredSize(new Dimension(w, h));
        card.setBorder(new EmptyBorder(10, 20, 20, 20));
        return card;
    }

    private GridBagConstraints formGC() {
        GridBagConstraints gc = new GridBagConstraints();
        gc.insets = new Insets(8, 20, 8, 20);
        gc.fill   = GridBagConstraints.HORIZONTAL;
        return gc;
    }

    private void addFormRow(JPanel panel, GridBagConstraints gc, String labelText, JComponent field, int row) {
        gc.gridy = row; gc.gridwidth = 1; gc.gridx = 0; gc.weightx = 0.3;
        JLabel label = new JLabel(labelText + ":"); label.setFont(FONT_LABEL); label.setForeground(C_MUTED);
        panel.add(label, gc);
        gc.gridx = 1; gc.weightx = 0.7;
        panel.add(field, gc);
    }

    private JTextField darkField(String hint) {
        JTextField field = new JTextField() {
            @Override protected void paintComponent(Graphics g) {
                super.paintComponent(g);
                if (getText().isEmpty()) {
                    g.setColor(C_MUTED.darker());
                    g.setFont(getFont().deriveFont(Font.ITALIC));
                    g.drawString(hint, 8, getHeight() / 2 + 5);
                }
            }
        };
        applyInputStyle(field);
        return field;
    }

    private JPasswordField darkPassField() {
        JPasswordField f = new JPasswordField();
        applyInputStyle(f);
        return f;
    }

    private void applyInputStyle(JComponent field) {
        field.setBackground(C_INPUT);
        field.setForeground(C_TEXT);
        field.setFont(FONT_LABEL);
        if (field instanceof javax.swing.text.JTextComponent)
            ((javax.swing.text.JTextComponent) field).setCaretColor(C_ACCENT);
        field.setBorder(new CompoundBorder(
            BorderFactory.createLineBorder(C_BORDER, 1), new EmptyBorder(6, 10, 6, 10)));
        field.setPreferredSize(new Dimension(200, 36));
        field.addFocusListener(new FocusAdapter() {
            @Override public void focusGained(FocusEvent e) {
                field.setBorder(new CompoundBorder(
                    BorderFactory.createLineBorder(C_ACCENT, 1), new EmptyBorder(6, 10, 6, 10)));
            }
            @Override public void focusLost(FocusEvent e) {
                field.setBorder(new CompoundBorder(
                    BorderFactory.createLineBorder(C_BORDER, 1), new EmptyBorder(6, 10, 6, 10)));
            }
        });
    }

    private JTextPane styledPane() {
        JTextPane p = new JTextPane();
        p.setEditable(false);
        p.setBackground(C_PANEL);
        p.setForeground(C_TEXT);
        p.setFont(FONT_MSG);
        p.setBorder(new EmptyBorder(8, 8, 8, 8));
        return p;
    }

    private JScrollPane darkScroll(JComponent c) {
        JScrollPane sp = new JScrollPane(c);
        sp.setBorder(BorderFactory.createLineBorder(C_BORDER));
        sp.setBackground(C_PANEL);
        sp.getViewport().setBackground(C_PANEL);
        sp.getVerticalScrollBar().setBackground(C_PANEL);
        return sp;
    }

    private JButton accentBtn(String text, Color bg) {
        JButton btn = new JButton(text) {
            @Override protected void paintComponent(Graphics g) {
                Graphics2D g2 = (Graphics2D) g.create();
                g2.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
                g2.setColor(getModel().isPressed() ? bg.darker() : getModel().isRollover() ? bg.brighter() : bg);
                g2.fillRoundRect(0, 0, getWidth(), getHeight(), 10, 10);
                g2.dispose();
                super.paintComponent(g);
            }
        };
        btn.setOpaque(false); btn.setContentAreaFilled(false); btn.setBorderPainted(false);
        btn.setForeground(Color.WHITE); btn.setFont(FONT_BTN);
        btn.setCursor(Cursor.getPredefinedCursor(Cursor.HAND_CURSOR));
        btn.setPreferredSize(new Dimension(180, 38));
        return btn;
    }

    private JButton outlineBtn(String text) {
        JButton btn = new JButton(text) {
            @Override protected void paintComponent(Graphics g) {
                Graphics2D g2 = (Graphics2D) g.create();
                g2.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
                g2.setColor(getModel().isRollover() ? C_BORDER : C_PANEL);
                g2.fillRoundRect(0, 0, getWidth(), getHeight(), 10, 10);
                g2.setColor(C_BORDER);
                g2.drawRoundRect(0, 0, getWidth()-1, getHeight()-1, 10, 10);
                g2.dispose();
                super.paintComponent(g);
            }
        };
        btn.setOpaque(false); btn.setContentAreaFilled(false); btn.setBorderPainted(false);
        btn.setForeground(C_TEXT); btn.setFont(FONT_BTN);
        btn.setCursor(Cursor.getPredefinedCursor(Cursor.HAND_CURSOR));
        btn.setPreferredSize(new Dimension(180, 38));
        return btn;
    }

    private JButton ghostBtn(String text) {
        JButton btn = new JButton(text);
        btn.setOpaque(false); btn.setContentAreaFilled(false); btn.setBorderPainted(false);
        btn.setForeground(C_MUTED); btn.setFont(FONT_LABEL);
        btn.setCursor(Cursor.getPredefinedCursor(Cursor.HAND_CURSOR));
        btn.setPreferredSize(new Dimension(180, 34));
        btn.addMouseListener(new MouseAdapter() {
            @Override public void mouseEntered(MouseEvent e) { btn.setForeground(C_TEXT); }
            @Override public void mouseExited(MouseEvent e)  { btn.setForeground(C_MUTED); }
        });
        return btn;
    }

    private JButton tabBtn(String text, boolean active) {
        JButton btn = new JButton(text);
        btn.setBackground(active ? C_ACCENT : C_PANEL);
        btn.setForeground(active ? Color.WHITE : C_MUTED);
        btn.setFont(FONT_BTN); btn.setFocusPainted(false); btn.setBorderPainted(false);
        btn.setCursor(Cursor.getPredefinedCursor(Cursor.HAND_CURSOR));
        btn.setPreferredSize(new Dimension(160, 34));
        return btn;
    }

    private JButton dangerBtn(String text) {
        JButton btn = new JButton(text);
        btn.setBackground(C_DANGER); btn.setForeground(Color.WHITE); btn.setFont(FONT_BTN);
        btn.setFocusPainted(false); btn.setBorderPainted(false);
        btn.setCursor(Cursor.getPredefinedCursor(Cursor.HAND_CURSOR));
        return btn;
    }

    private JLabel centeredLabel(String text, Font font, Color color) {
        JLabel l = new JLabel(text, SwingConstants.CENTER);
        l.setFont(font); l.setForeground(color); l.setAlignmentX(Component.CENTER_ALIGNMENT);
        return l;
    }

    private void showError(String msg) {
        JOptionPane.showMessageDialog(this, msg, "Error", JOptionPane.ERROR_MESSAGE);
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // MAIN
    // ═══════════════════════════════════════════════════════════════════════════
    public static void main(String[] args) {
        try {
            UIManager.setLookAndFeel(UIManager.getCrossPlatformLookAndFeelClassName());
            UIManager.put("OptionPane.background",        new Color(22, 27, 34));
            UIManager.put("Panel.background",             new Color(22, 27, 34));
            UIManager.put("OptionPane.messageForeground", new Color(230, 237, 243));
            UIManager.put("Button.background",            new Color(48, 54, 61));
            UIManager.put("Button.foreground",            new Color(230, 237, 243));
        } catch (Exception ignored) {}
        SwingUtilities.invokeLater(SwingChat::new);
    }
}
