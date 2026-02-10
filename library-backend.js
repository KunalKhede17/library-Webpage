// Library Management System Backend
// Using Node.js, Express, and MongoDB/Mongoose

const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

// Connect to MongoDB
mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/librarydb', {
    useNewUrlParser: true,
    useUnifiedTopology: true,
});

// Define Schemas
const bookSchema = new mongoose.Schema({
    title: { type: String, required: true },
    author: { type: String, required: true },
    isbn: { type: String, required: true, unique: true },
    genre: { type: String, required: true },
    published: { type: Number, required: true },
    copies: { type: Number, required: true, default: 1 },
    available: { type: Number, required: true, default: 1 },
    description: { type: String },
    addedDate: { type: Date, default: Date.now }
});

const memberSchema = new mongoose.Schema({
    firstName: { type: String, required: true },
    lastName: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    phone: { type: String },
    address: { type: String },
    joinDate: { type: Date, default: Date.now },
    status: { type: String, default: 'Active' } // Active, Inactive
});

const borrowingSchema = new mongoose.Schema({
    memberId: { type: mongoose.Schema.Types.ObjectId, ref: 'Member', required: true },
    bookId: { type: mongoose.Schema.Types.ObjectId, ref: 'Book', required: true },
    borrowDate: { type: Date, required: true, default: Date.now },
    dueDate: { type: Date, required: true },
    returnDate: { type: Date },
    status: { type: String, default: 'Active' } // Active, Overdue, Returned
});

// Create Models
const Book = mongoose.model('Book', bookSchema);
const Member = mongoose.model('Member', memberSchema);
const Borrowing = mongoose.model('Borrowing', borrowingSchema);

// Authentication Schema (for user accounts)
const userSchema = new mongoose.Schema({
    username: { type: String, required: true, unique: true },
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    role: { type: String, default: 'librarian' }, // librarian, admin
    createdAt: { type: Date, default: Date.now }
});

const User = mongoose.model('User', userSchema);

// Routes

// Authentication Routes
app.post('/api/auth/register', async (req, res) => {
    try {
        const { username, email, password } = req.body;

        // Check if user already exists
        const existingUser = await User.findOne({ $or: [{ email }, { username }] });
        if (existingUser) {
            return res.status(400).json({ message: 'User already exists' });
        }

        // Hash password
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        // Create new user
        const newUser = new User({
            username,
            email,
            password: hashedPassword
        });

        await newUser.save();

        // Generate JWT token
        const token = jwt.sign(
            { userId: newUser._id, role: newUser.role },
            process.env.JWT_SECRET || 'fallback_secret_key',
            { expiresIn: '24h' }
        );

        res.status(201).json({
            message: 'User registered successfully',
            token,
            user: {
                id: newUser._id,
                username: newUser.username,
                email: newUser.email,
                role: newUser.role
            }
        });
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
});

app.post('/api/auth/login', async (req, res) => {
    try {
        const { email, password } = req.body;

        // Find user
        const user = await User.findOne({ email });
        if (!user) {
            return res.status(400).json({ message: 'Invalid credentials' });
        }

        // Check password
        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.status(400).json({ message: 'Invalid credentials' });
        }

        // Generate JWT token
        const token = jwt.sign(
            { userId: user._id, role: user.role },
            process.env.JWT_SECRET || 'fallback_secret_key',
            { expiresIn: '24h' }
        );

        res.json({
            message: 'Login successful',
            token,
            user: {
                id: user._id,
                username: user.username,
                email: user.email,
                role: user.role
            }
        });
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
});

// Books Routes
app.get('/api/books', async (req, res) => {
    try {
        const { page = 1, limit = 10, search = '', genre = '' } = req.query;
        
        const query = {};
        if (search) {
            query.$or = [
                { title: { $regex: search, $options: 'i' } },
                { author: { $regex: search, $options: 'i' } }
            ];
        }
        if (genre) {
            query.genre = { $regex: genre, $options: 'i' };
        }

        const books = await Book.find(query)
            .limit(limit * 1)
            .skip((page - 1) * limit)
            .sort({ title: 1 });

        const total = await Book.countDocuments(query);

        res.json({
            books,
            totalPages: Math.ceil(total / limit),
            currentPage: page,
            total
        });
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
});

app.get('/api/books/:id', async (req, res) => {
    try {
        const book = await Book.findById(req.params.id);
        if (!book) {
            return res.status(404).json({ message: 'Book not found' });
        }
        res.json(book);
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
});

app.post('/api/books', async (req, res) => {
    try {
        const book = new Book(req.body);
        await book.save();
        res.status(201).json(book);
    } catch (error) {
        res.status(400).json({ message: 'Error creating book', error: error.message });
    }
});

app.put('/api/books/:id', async (req, res) => {
    try {
        const book = await Book.findByIdAndUpdate(req.params.id, req.body, { new: true });
        if (!book) {
            return res.status(404).json({ message: 'Book not found' });
        }
        res.json(book);
    } catch (error) {
        res.status(400).json({ message: 'Error updating book', error: error.message });
    }
});

app.delete('/api/books/:id', async (req, res) => {
    try {
        const book = await Book.findByIdAndDelete(req.params.id);
        if (!book) {
            return res.status(404).json({ message: 'Book not found' });
        }
        res.json({ message: 'Book deleted successfully' });
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
});

// Members Routes
app.get('/api/members', async (req, res) => {
    try {
        const { page = 1, limit = 10, search = '' } = req.query;
        
        const query = {};
        if (search) {
            query.$or = [
                { firstName: { $regex: search, $options: 'i' } },
                { lastName: { $regex: search, $options: 'i' } },
                { email: { $regex: search, $options: 'i' } }
            ];
        }

        const members = await Member.find(query)
            .limit(limit * 1)
            .skip((page - 1) * limit)
            .sort({ firstName: 1 });

        const total = await Member.countDocuments(query);

        res.json({
            members,
            totalPages: Math.ceil(total / limit),
            currentPage: page,
            total
        });
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
});

app.get('/api/members/:id', async (req, res) => {
    try {
        const member = await Member.findById(req.params.id);
        if (!member) {
            return res.status(404).json({ message: 'Member not found' });
        }
        res.json(member);
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
});

app.post('/api/members', async (req, res) => {
    try {
        const member = new Member(req.body);
        await member.save();
        res.status(201).json(member);
    } catch (error) {
        res.status(400).json({ message: 'Error creating member', error: error.message });
    }
});

app.put('/api/members/:id', async (req, res) => {
    try {
        const member = await Member.findByIdAndUpdate(req.params.id, req.body, { new: true });
        if (!member) {
            return res.status(404).json({ message: 'Member not found' });
        }
        res.json(member);
    } catch (error) {
        res.status(400).json({ message: 'Error updating member', error: error.message });
    }
});

app.delete('/api/members/:id', async (req, res) => {
    try {
        const member = await Member.findByIdAndDelete(req.params.id);
        if (!member) {
            return res.status(404).json({ message: 'Member not found' });
        }
        res.json({ message: 'Member deleted successfully' });
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
});

// Borrowing Routes
app.get('/api/borrowings', async (req, res) => {
    try {
        const { page = 1, limit = 10, status = '' } = req.query;
        
        const query = {};
        if (status) {
            query.status = status;
        }

        const borrowings = await Borrowing.find(query)
            .populate('memberId')
            .populate('bookId')
            .limit(limit * 1)
            .skip((page - 1) * limit)
            .sort({ borrowDate: -1 });

        const total = await Borrowing.countDocuments(query);

        res.json({
            borrowings,
            totalPages: Math.ceil(total / limit),
            currentPage: page,
            total
        });
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
});

app.get('/api/borrowings/:id', async (req, res) => {
    try {
        const borrowing = await Borrowing.findById(req.params.id)
            .populate('memberId')
            .populate('bookId');
        if (!borrowing) {
            return res.status(404).json({ message: 'Borrowing record not found' });
        }
        res.json(borrowing);
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
});

app.post('/api/borrowings', async (req, res) => {
    try {
        const { memberId, bookId, dueDate } = req.body;

        // Check if book is available
        const book = await Book.findById(bookId);
        if (!book || book.available <= 0) {
            return res.status(400).json({ message: 'Book is not available for borrowing' });
        }

        // Create borrowing record
        const borrowing = new Borrowing({
            memberId,
            bookId,
            dueDate
        });

        await borrowing.save();

        // Update book availability
        book.available -= 1;
        await book.save();

        res.status(201).json(borrowing);
    } catch (error) {
        res.status(400).json({ message: 'Error creating borrowing record', error: error.message });
    }
});

app.put('/api/borrowings/:id/return', async (req, res) => {
    try {
        const borrowing = await Borrowing.findByIdAndUpdate(
            req.params.id,
            { 
                returnDate: new Date(),
                status: 'Returned'
            },
            { new: true }
        ).populate('bookId');

        if (!borrowing) {
            return res.status(404).json({ message: 'Borrowing record not found' });
        }

        // Update book availability
        const book = await Book.findById(borrowing.bookId._id);
        if (book) {
            book.available += 1;
            await book.save();
        }

        res.json(borrowing);
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
});

// Statistics Route
app.get('/api/stats', async (req, res) => {
    try {
        const totalBooks = await Book.countDocuments();
        const totalMembers = await Member.countDocuments();
        const totalBorrowings = await Borrowing.countDocuments();
        const activeBorrowings = await Borrowing.countDocuments({ 
            status: { $in: ['Active', 'Overdue'] } 
        });
        const overdueBorrowings = await Borrowing.countDocuments({ status: 'Overdue' });

        const stats = {
            totalBooks,
            totalMembers,
            totalBorrowings,
            activeBorrowings,
            overdueBorrowings,
            availableBooks: totalBooks - activeBorrowings
        };

        res.json(stats);
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
});

// Health Check Route
app.get('/api/health', (req, res) => {
    res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// Start server
app.listen(PORT, () => {
    console.log(`
╔════════════════════════════════════════════════════════════════════════════════════════════════════╗
║                                      LIBRARY MANAGEMENT SYSTEM                                     ║
║                                            BACKEND SERVER                                          ║
╚════════════════════════════════════════════════════════════════════════════════════════════════════╝

🚀 Server running on port ${PORT}
📡 API Base URL: http://localhost:${PORT}/api
📚 API Documentation:
   GET    /api/books          - Get all books
   POST   /api/books          - Add new book
   GET    /api/books/:id      - Get specific book
   PUT    /api/books/:id      - Update book
   DELETE /api/books/:id      - Delete book
   
   GET    /api/members        - Get all members
   POST   /api/members        - Add new member
   GET    /api/members/:id    - Get specific member
   PUT    /api/members/:id    - Update member
   DELETE /api/members/:id    - Delete member
   
   GET    /api/borrowings     - Get all borrowings
   POST   /api/borrowings     - Create borrowing record
   PUT    /api/borrowings/:id/return - Return borrowed book
   GET    /api/borrowings/:id - Get specific borrowing
   GET    /api/stats          - Get system statistics
   POST   /api/auth/login     - User login
   POST   /api/auth/register  - User registration
   GET    /api/health         - Health check

🔧 Dependencies:
   - Express: Web framework
   - Mongoose: MongoDB ODM
   - Bcrypt: Password hashing
   - JWT: Token-based authentication
   - Cors: Cross-origin resource sharing

💡 To use the API, send requests to http://localhost:${PORT}/api/endpoint
`);
});

module.exports = app;