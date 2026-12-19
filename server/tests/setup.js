// Dummy values so modules that create clients at import time can load in tests.
process.env.SUPABASE_URL = process.env.SUPABASE_URL || "http://localhost:54321";
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "test-key";
process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY || "test-key";
process.env.NODE_ENV = "test";
