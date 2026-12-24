// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Nomi degli OID più comuni (certificati, chiavi, CMS, PKCS).

/** Righe «radice: ultimo arco=nome, …» per non ripetere il prefisso. */
const GROUPS: Record<string, string> = {
  '2.5.4': '3=commonName 4=surname 5=serialNumber 6=countryName 7=localityName 8=stateOrProvinceName 9=streetAddress 10=organizationName 11=organizationalUnitName 12=title 13=description 15=businessCategory 17=postalCode 41=name 42=givenName 43=initials 46=dnQualifier 65=pseudonym 97=organizationIdentifier',
  '2.5.29': '9=subjectDirectoryAttributes 14=subjectKeyIdentifier 15=keyUsage 16=privateKeyUsagePeriod 17=subjectAltName 18=issuerAltName 19=basicConstraints 20=cRLNumber 21=cRLReason 24=invalidityDate 27=deltaCRLIndicator 28=issuingDistributionPoint 29=certificateIssuer 30=nameConstraints 31=cRLDistributionPoints 32=certificatePolicies 33=policyMappings 35=authorityKeyIdentifier 36=policyConstraints 37=extKeyUsage 46=freshestCRL 54=inhibitAnyPolicy',
  '2.5.29.32': '0=anyPolicy',
  '2.5.29.37': '0=anyExtendedKeyUsage',
  '1.2.840.113549.1.1': '1=rsaEncryption 2=md2WithRSAEncryption 4=md5WithRSAEncryption 5=sha1WithRSAEncryption 7=RSAES-OAEP 8=mgf1 10=RSASSA-PSS 11=sha256WithRSAEncryption 12=sha384WithRSAEncryption 13=sha512WithRSAEncryption 14=sha224WithRSAEncryption',
  '1.2.840.113549.1.5': '12=PBKDF2 13=PBES2',
  '1.2.840.113549.1.7': '1=data 2=signedData 3=envelopedData 4=signedAndEnvelopedData 5=digestedData 6=encryptedData',
  '1.2.840.113549.1.9': '1=emailAddress 2=unstructuredName 3=contentType 4=messageDigest 5=signingTime 6=countersignature 7=challengePassword 8=unstructuredAddress 14=extensionRequest 15=smimeCapabilities 20=friendlyName 21=localKeyID',
  '1.2.840.113549.1.9.16.1': '4=tstInfo',
  '1.2.840.113549.1.9.16.2': '12=signingCertificate 14=timeStampToken 47=signingCertificateV2',
  '1.2.840.113549.1.12.10.1': '1=keyBag 2=pkcs8ShroudedKeyBag 3=certBag 4=crlBag 5=secretBag 6=safeContentsBag',
  '1.2.840.113549.2': '5=md5 7=hmacWithSHA1 9=hmacWithSHA256 10=hmacWithSHA384 11=hmacWithSHA512',
  '1.2.840.113549.3': '7=des-ede3-cbc',
  '1.2.840.10040.4': '1=dsa 3=dsa-with-sha1',
  '1.2.840.10045': '2.1=ecPublicKey 4.1=ecdsa-with-SHA1 4.3.1=ecdsa-with-SHA224 4.3.2=ecdsa-with-SHA256 4.3.3=ecdsa-with-SHA384 4.3.4=ecdsa-with-SHA512 3.1.1=prime192v1 3.1.7=prime256v1',
  '1.2.840.10046.2': '1=dhpublicnumber',
  '1.3.132.0': '10=secp256k1 33=secp224r1 34=secp384r1 35=secp521r1',
  '1.3.101': '110=X25519 111=X448 112=Ed25519 113=Ed448',
  '1.3.14.3.2': '26=sha1',
  '2.16.840.1.101.3.4.1': '2=aes128-CBC 6=aes128-GCM 22=aes192-CBC 26=aes192-GCM 42=aes256-CBC 46=aes256-GCM',
  '2.16.840.1.101.3.4.2': '1=sha256 2=sha384 3=sha512 4=sha224 8=sha3-256 9=sha3-384 10=sha3-512',
  '2.16.840.1.101.3.4.3': '2=dsa-with-sha256 17=ML-DSA-44 18=ML-DSA-65 19=ML-DSA-87',
  '2.16.840.1.101.3.4.4': '1=ML-KEM-512 2=ML-KEM-768 3=ML-KEM-1024',
  '1.3.6.1.5.5.7': '1.1=authorityInfoAccess 1.3=qcStatements 1.11=subjectInfoAccess 1.24=tlsFeature 2.1=cps 2.2=unotice 3.1=serverAuth 3.2=clientAuth 3.3=codeSigning 3.4=emailProtection 3.8=timeStamping 3.9=OCSPSigning 48.1=ocsp 48.2=caIssuers',
  '1.3.6.1.5.5.7.48.1': '1=ocspBasic 2=ocspNonce 5=ocspNoCheck',
  '1.3.6.1.4.1.11129.2.4': '2=signedCertificateTimestampList 3=ctPoison',
  '1.3.6.1.4.1.311': '2.1.4=SPC_INDIRECT_DATA 10.3.3=serverGatedCrypto 10.3.4=encryptedFileSystem 20.2=certificateTemplateName 20.2.2=smartcardLogon 20.2.3=userPrincipalName 21.7=certificateTemplate 60.2.1.1=jurisdictionL 60.2.1.2=jurisdictionST 60.2.1.3=jurisdictionC',
  '0.4.0.1862.1': '1=etsiQcCompliance 4=etsiQcSSCD 5=etsiQcPDS 6=etsiQcType',
  '2.23.140.1': '1=extendedValidation 2.1=domainValidated 2.2=organizationValidated 2.3=individualValidated',
  '0.9.2342.19200300.100.1': '1=userId 25=domainComponent',
  '2.16.840.1.113730.1': '1=netscapeCertType 13=netscapeComment',
};

export const OID_NAMES: ReadonlyMap<string, string> = new Map(
  Object.entries(GROUPS).flatMap(([root, list]) =>
    list.split(' ').map((item): [string, string] => {
      const [arc, name] = item.split('=');
      return [`${root}.${arc}`, name];
    }),
  ),
);
