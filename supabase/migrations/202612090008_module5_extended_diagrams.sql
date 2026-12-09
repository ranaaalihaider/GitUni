-- Migration: 202612090008_module5_extended_diagrams.sql
-- Adds 5 Next.js + TypeScript specialized diagram types (DG-13 to DG-17)

ALTER TYPE public.diagram_type ADD VALUE IF NOT EXISTS 'api_request_sequence';
ALTER TYPE public.diagram_type ADD VALUE IF NOT EXISTS 'external_packages';
ALTER TYPE public.diagram_type ADD VALUE IF NOT EXISTS 'state_hook_flow';
ALTER TYPE public.diagram_type ADD VALUE IF NOT EXISTS 'type_contracts';
ALTER TYPE public.diagram_type ADD VALUE IF NOT EXISTS 'module_instability';
