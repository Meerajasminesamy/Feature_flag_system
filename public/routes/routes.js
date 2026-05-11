const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const User = require('../models/user');
const Organization = require('../models/organization');
const Feature = require('../models/feature');

const router = express.Router();


// =============================
// ERROR WRAPPER
// =============================
const asyncHandler = fn => (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
};


// =============================
// VALIDATION MIDDLEWARE
// =============================
const validate = (fields) => (req, res, next) => {

    for (let field of fields) {

        if (
            req.body[field] === undefined ||
            req.body[field] === null
        ) {
            return res.status(400).json({
                message: `${field} is required`
            });
        }
    }

    next();
};

// =============================
// AUTH MIDDLEWARE
// =============================
const auth = (req, res, next) => {

    const authHeader = req.headers.authorization;

    if (!authHeader) {
        return res.status(401).json({
            message: "No token provided"
        });
    }

    const token = authHeader.split(' ')[1];

    if (!token) {
        return res.status(401).json({
            message: "Invalid token format"
        });
    }

    try {

        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET
        );

        req.user = decoded;
        next();

    } catch (err) {

        return res.status(401).json({
            message: "Invalid token"
        });
    }
};
// =============================
// ROLE MIDDLEWARE
// =============================

const allowRoles = (...roles) => {

    return (req, res, next) => {

        if (!req.user) {

            return res.status(401).json({
                message: "Unauthorized"
            });
        }

        if (!roles.includes(req.user.role)) {

            return res.status(403).json({
                message: "Access Denied"
            });
        }

        next();
    };
};
// =============================
// SUPER ADMIN LOGIN
// =============================
router.post('/superadmin/login',
    validate(['email', 'password']),
    asyncHandler(async (req, res) => {

        const { email, password } = req.body;

        if (
            email === process.env.SUPER_ADMIN_EMAIL &&
            password === process.env.SUPER_ADMIN_PASSWORD
        ) {
            const token = jwt.sign(
                { role: 'superadmin' },
                process.env.JWT_SECRET,
                { expiresIn: '1d' }
            );

            return res.json({ token, message: 'Login Success' });
        }

        return res.status(401).json({ message: 'Invalid Credentials' });
    })
);


// =============================
// CREATE ORGANIZATION
// =============================
router.post('/organizations/create',
    auth,
    allowRoles('superadmin'),
    validate(['name']),
    asyncHandler(async (req, res) => {

        const organization = new Organization({
            name: req.body.name
        });

        await organization.save();

        res.json(organization);
    })
);


// =============================
// GET ORGANIZATIONS
// =============================
router.get('/organizations',
    auth,
    allowRoles('superadmin'),
    asyncHandler(async (req, res) => {

        const organizations = await Organization.find();
        res.json(organizations);
    })
);


// =============================
// ADMIN SIGNUP
// =============================
router.post('/admin/signup',
    validate(['name', 'email', 'password', 'organizationId']),
    asyncHandler(async (req, res) => {
          console.log(req.body);
        const { name, email, password, organizationId } = req.body;

        const hashedPassword = await bcrypt.hash(password, 10);

        const user = new User({
            name,
            email,
            password: hashedPassword,
            role: 'admin',
            organizationId
        });

        await user.save();

        res.json({ message: 'Signup Success' });
    })
);


// =============================
// ADMIN LOGIN
// =============================
router.post('/admin/login',
    validate(['email', 'password']),
    asyncHandler(async (req, res) => {

        const { email, password } = req.body;

        const user = await User.findOne({ email });

        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        const isMatch = await bcrypt.compare(password, user.password);

        if (!isMatch) {
            return res.status(401).json({ message: 'Wrong Password' });
        }

        const token = jwt.sign(
            {
                id: user._id,
                organizationId: user.organizationId,
                role: user.role
            },
            process.env.JWT_SECRET,
            { expiresIn: '1d' }
        );

        res.json({
            token,
            organizationId: user.organizationId
        });
    })
);


// =============================
// CREATE FEATURE
// =============================
router.post('/features/create',
    auth,
    allowRoles('admin'),
    validate(['featureKey', 'organizationId']),
    asyncHandler(async (req, res) => {

        const org = await Organization.findById(req.body.organizationId);
        if (!org) {
            return res.status(404).json({ message: "Org not found" });
        }

        const feature = new Feature({
            featureKey: req.body.featureKey,
            enabled: req.body.enabled ?? true,
            organizationId: req.body.organizationId
        });

        await feature.save();

        res.json(feature);
    })
);


// =============================
// GET FEATURES
// =============================
router.get('/features/:organizationId',
    auth,
    allowRoles('admin'),
    asyncHandler(async (req, res) => {

        const features = await Feature.find({
            organizationId: req.params.organizationId
        });

        res.json(features);
    })
);

// =============================
// UPDATE FEATURE
// =============================
router.put('/features/:id',
    auth,
    allowRoles('admin'),
    asyncHandler(async (req, res) => {

        const updateData = {};

        // Update Feature Name
        if (req.body.featureKey !== undefined) {

            updateData.featureKey =
                req.body.featureKey;
        }

        // Update Feature Status
        if (req.body.enabled !== undefined) {

            updateData.enabled =
                req.body.enabled;
        }

        const feature =
            await Feature.findByIdAndUpdate(

                req.params.id,

                updateData,

                { new: true }
            );

        if (!feature) {

            return res.status(404).json({
                message: "Feature not found"
            });
        }

        res.json({
            message: "Feature Updated ✔",
            feature
        });
    })
);

// =============================
// DELETE FEATURE
// =============================
router.delete('/features/:id',
    auth,
    allowRoles('admin'),
    asyncHandler(async (req, res) => {

        await Feature.findByIdAndDelete(req.params.id);

        res.json({ message: 'Deleted' });
    })
);


// =============================
// CHECK FEATURE
// =============================
router.post('/check-feature',
    validate(['featureKey', 'organizationId']),
    asyncHandler(async (req, res) => {

        const { featureKey, organizationId } = req.body;

        const feature = await Feature.findOne({
            featureKey,
            organizationId
        });

        if (!feature) {
            return res.json({ enabled: false });
        }

        res.json({
            enabled: feature.enabled
        });
    })
);


// =============================
// GLOBAL ERROR HANDLER
// =============================
router.use((err, req, res, next) => {
    console.error(err);

    res.status(500).json({
        message: 'Server Error',
        error: err.message
    });
});


module.exports = router;