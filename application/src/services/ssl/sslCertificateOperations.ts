
import { pb, getCurrentEndpoint } from "@/lib/pocketbase";
import type { AddSSLCertificateDto, SSLCertificate } from "./types";
import { determineSSLStatus } from "./sslStatusUtils";
import { toast } from "sonner";

const probeAndSyncSSLCertificate = async (
  certificate: SSLCertificate
): Promise<SSLCertificate> => {
  const now = new Date();
  const nowISO = now.toISOString();
  const intervalDays = Math.max(1, Number(certificate.check_interval) || 1);
  const nextCheckISO = new Date(now.getTime() + intervalDays * 86400000).toISOString();
  const warningThreshold = Number(certificate.warning_threshold) || 30;
  const expiryThreshold = Number(certificate.expiry_threshold) || 7;

  const response = await fetch(`${getCurrentEndpoint()}/api/cejjas/probe`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(pb.authStore.token ? { Authorization: `Bearer ${pb.authStore.token}` } : {}),
    },
    body: JSON.stringify({
      type: "ssl",
      host: certificate.domain,
      port: 443,
      timeout: 10,
    }),
  });

  if (!response.ok) {
    throw new Error(`Probe SSL HTTP ${response.status}`);
  }

  const probe = await response.json();
  if (!probe.success) {
    const updatedErr = await pb.collection("ssl_certificates").update(certificate.id, {
      status: "error",
      check_at: nextCheckISO,
      last_notified: certificate.last_notified || nowISO,
    });
    return updatedErr as unknown as SSLCertificate;
  }

  const validFrom = probe.ssl_valid_from || nowISO;
  const validTill = probe.ssl_valid_till || nowISO;
  const daysLeft = Number(probe.ssl_days_left ?? 0);
  const fromMs = Date.parse(validFrom);
  const tillMs = Date.parse(validTill);
  const validityDays =
    Number.isFinite(fromMs) && Number.isFinite(tillMs) && tillMs > fromMs
      ? Math.round((tillMs - fromMs) / 86400000)
      : Math.max(0, daysLeft);

  const status = determineSSLStatus(daysLeft, warningThreshold, expiryThreshold);
  const serialNum = Number(probe.ssl_serial_number);

  const updatePayload: Record<string, unknown> = {
    status,
    valid_from: validFrom,
    valid_till: validTill,
    validity_days: validityDays,
    days_left: daysLeft,
    valid_days_to_expire: daysLeft,
    issuer_cn: probe.ssl_issuer || "",
    issuer_o: probe.ssl_issuer || "",
    issued_to: probe.ssl_subject || certificate.domain,
    cert_alg: probe.ssl_algorithm || "",
    cert_sans: probe.ssl_sans || "",
    resolved_ip: probe.ssl_resolved_ip || "",
    check_at: nextCheckISO,
    last_notified: certificate.last_notified || nowISO,
  };

  if (Number.isFinite(serialNum) && serialNum > 0) {
    updatePayload.serial_number = serialNum;
  }

  const updated = await pb.collection("ssl_certificates").update(certificate.id, updatePayload);
  return updated as unknown as SSLCertificate;
};

/**
 * Add a new SSL certificate to monitor and execute an immediate live TLS probe
 */
export const addSSLCertificate = async (
  certificateData: AddSSLCertificateDto
): Promise<SSLCertificate> => {
  try {
    const currentTime = new Date().toISOString();
    
    const data = {
      domain: certificateData.domain.trim(),
      issued_to: certificateData.domain.trim(),
      issuer_o: "",
      status: "pending",
      cert_sans: "",
      cert_alg: "",
      serial_number: 0,
      valid_from: currentTime,
      valid_till: currentTime,
      validity_days: 0,
      days_left: 0,
      warning_threshold: Number(certificateData.warning_threshold) || 30,
      expiry_threshold: Number(certificateData.expiry_threshold) || 7,
      notification_channel: certificateData.notification_channel || "",
      notification_id: certificateData.notification_id || "",
      template_id: certificateData.template_id || "",
      check_interval: Number(certificateData.check_interval) || 1,
      check_at: currentTime,
      last_notified: currentTime,
    };

    const record = (await pb.collection("ssl_certificates").create(data)) as unknown as SSLCertificate;
    try {
      return await probeAndSyncSSLCertificate(record);
    } catch {
      return record;
    }
  } catch (error) {
    throw error;
  }
};

/**
 * Check and update a specific SSL certificate using the CEJJAS probe engine
 */
export const checkAndUpdateCertificate = async (
  certificateId: string
): Promise<SSLCertificate> => {
  try {
    const certificate = (await pb
      .collection("ssl_certificates")
      .getOne(certificateId)) as unknown as SSLCertificate;

    if (!certificate) {
      throw new Error(`Certificate with ID ${certificateId} not found`);
    }

    return await probeAndSyncSSLCertificate(certificate);
  } catch (error) {
    throw error;
  }
};

/**
 * Trigger immediate SSL check via probe engine
 */
export const triggerImmediateCheck = async (certificateId: string): Promise<void> => {
  try {
    await checkAndUpdateCertificate(certificateId);
    toast.success("Verificación SSL completada");
  } catch (error) {
    toast.error("Error al verificar certificado SSL");
    throw error;
  }
};

/**
 * Delete an SSL certificate from monitoring
 */
export const deleteSSLCertificate = async (id: string): Promise<boolean> => {
  try {
    await pb.collection("ssl_certificates").delete(id);
    return true;
  } catch (error) {
    throw error;
  }
};

/**
 * Refresh all SSL certificates
 */
export const refreshAllCertificates = async (): Promise<{ success: number; failed: number }> => {
  try {
    const response = await pb.collection("ssl_certificates").getList(1, 100);
    const certificates = response.items as unknown as SSLCertificate[];

    let success = 0;
    let failed = 0;

    for (const cert of certificates) {
      try {
        await probeAndSyncSSLCertificate(cert);
        success++;
      } catch {
        failed++;
      }
    }

    return { success, failed };
  } catch (error) {
    throw error;
  }
};