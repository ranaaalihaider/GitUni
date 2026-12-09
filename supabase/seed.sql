-- Seed data: initial university directory (all self-declared / unverified per CON-15)
INSERT INTO public.universities (name, country, is_user_submitted, verified)
VALUES
  ('COMSATS University Islamabad', 'Pakistan', false, false),
  ('National University of Sciences and Technology (NUST)', 'Pakistan', false, false),
  ('FAST National University of Computer and Emerging Sciences', 'Pakistan', false, false),
  ('Lahore University of Management Sciences (LUMS)', 'Pakistan', false, false),
  ('Ghulam Ishaq Khan Institute (GIKI)', 'Pakistan', false, false),
  ('University of Engineering and Technology (UET) Lahore', 'Pakistan', false, false),
  ('Quaid-i-Azam University', 'Pakistan', false, false),
  ('University of the Punjab', 'Pakistan', false, false),
  ('NED University of Engineering and Technology', 'Pakistan', false, false),
  ('Air University Islamabad', 'Pakistan', false, false),
  ('Bahria University', 'Pakistan', false, false),
  ('Information Technology University (ITU) Lahore', 'Pakistan', false, false),
  ('Institute of Business Administration (IBA) Karachi', 'Pakistan', false, false),
  ('Pakistan Institute of Engineering and Applied Sciences (PIEAS)', 'Pakistan', false, false),
  ('University of Karachi', 'Pakistan', false, false),
  ('Massachusetts Institute of Technology (MIT)', 'United States', false, false),
  ('Stanford University', 'United States', false, false),
  ('University of Oxford', 'United Kingdom', false, false),
  ('University of Toronto', 'Canada', false, false),
  ('ETH Zurich', 'Switzerland', false, false)
ON CONFLICT (name) DO NOTHING;
